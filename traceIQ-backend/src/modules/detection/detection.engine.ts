import Redis from 'ioredis';
import { AuditEventJobData, DetectionContext, DetectionRule, TriggerResult } from './detection.types';
import { detectionRules } from './detection.rules';
import { detectionRepository } from '../../models/detection.repository';
import { webhookService } from '../../services/webhook.service';
import { logger } from '../../config/logger';

// What the engine needs to save an alert and notify the customer. Passed in so tests
// can use fakes instead of a real database and HTTP calls.
export interface DetectionDeps {
  saveDetection: (data: Omit<TriggerResult, 'cooldownKey' | 'cooldownSeconds'> & { tenantId: string; triggeredAt: Date }) => Promise<any>;
  fireWebhook: (tenantId: string, detection: any) => Promise<void>;
}

// Claims a rule's cooldown, measured in EVENT time rather than wall-clock time.
//
// Why event time: when history is imported, days of events arrive within minutes.
// A wall-clock cooldown ("quiet for 15 real minutes") would then silence every later
// attack by the same actor in the import. Instead the key stores the event time of the
// last alert, and a new alert is allowed once the events are far enough apart.
//
// Redis runs a Lua script as one atomic step, so two workers handling the same actor
// at the same moment can't both claim the alert.
//   KEYS[1] = cooldown key, ARGV[1] = this event's time (ms), ARGV[2] = cooldown (ms)
//   Returns -1 if still cooling down; otherwise claims it and returns the previous
//   alert's time (0 if there was none), so a failed save can restore it.
const CLAIM_COOLDOWN_SCRIPT = `
local last = redis.call('GET', KEYS[1])
if last and math.abs(tonumber(ARGV[1]) - tonumber(last)) < tonumber(ARGV[2]) then
  return -1
end
redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
if last then return tonumber(last) end
return 0
`;

const defaultDeps: DetectionDeps = {
  saveDetection: data => detectionRepository.saveDetection(data),
  fireWebhook: (tenantId, detection) => webhookService.fire(tenantId, detection),
};

export class DetectionEngine {
  constructor(
    private redisClient: Redis,
    private rules: DetectionRule[] = detectionRules,
    private deps: DetectionDeps = defaultDeps,
  ) {}

  /**
   * Evaluates an incoming audit event against all active detection rules.
   * If any rules are triggered, it saves the detection to the database.
   */
  async runDetections(event: AuditEventJobData) {
    if (!event.id) {
      logger.warn({ event }, 'Event missing ID. Skipping detections.');
      return;
    }

    const context: DetectionContext = {
      redisClient: this.redisClient,
      tenantId: event.tenantId,
      actor: event.actor,
      eventId: event.id,
      occurredAt: event.occurredAt ?? new Date(),
    };

    const activeRules = this.rules.filter(rule => rule.enabled);
    let anyRuleFailed = false;

    for (const rule of activeRules) {
      try {
        const triggerResult = await rule.evaluate(event, context);
        if (!triggerResult) continue;

        const { cooldownKey, cooldownSeconds, ...detection } = triggerResult;
        const eventTime = context.occurredAt.getTime();
        const cooldownMs = cooldownSeconds * 1000;

        const previous = Number(await this.redisClient.eval(
          CLAIM_COOLDOWN_SCRIPT, 1, cooldownKey, eventTime, cooldownMs,
        ));
        if (previous === -1) continue; // an alert for this actor was raised recently

        let saved;
        try {
          // The alert is dated by the event that triggered it, so imported history
          // shows when the attack happened, not when it was imported.
          saved = await this.deps.saveDetection({ ...detection, tenantId: event.tenantId, triggeredAt: context.occurredAt });
        } catch (saveError) {
          // Undo the claim, otherwise the rule would stay silent for the whole
          // cooldown even though no alert was ever stored. The next matching event
          // (or a retry of this job) can then raise it again.
          if (previous === 0) await this.redisClient.del(cooldownKey);
          else await this.redisClient.set(cooldownKey, String(previous), 'PX', cooldownMs);
          throw saveError;
        }

        logger.info({ actor: detection.actor, tenantId: event.tenantId }, `🚨 Detection Triggered: ${rule.name}`);

        // Fire webhook asynchronously — failures are logged but never block detection saving
        this.deps.fireWebhook(event.tenantId, saved);
      } catch (error) {
        // Log the error but keep evaluating the other rules.
        // pino only serializes Error objects under the `err` key; `{ error }` logs as {}.
        logger.error({ err: error }, `Error evaluating detection rule ${rule.name}`);
        anyRuleFailed = true;
      }
    }

    // Fail the job so BullMQ retries it. The retry is safe: the event is saved under
    // the same ID, rules that already raised their alert are held back by their
    // cooldown, and the rule that failed gets another chance.
    if (anyRuleFailed) {
      throw new Error('One or more detection rules failed; the job will be retried');
    }
  }
}
