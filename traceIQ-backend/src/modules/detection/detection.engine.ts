import Redis from 'ioredis';
import { AuditEventJobData, DetectionContext, DetectionRule, RuleLookup, TriggerResult } from './detection.types';
import { detectionRules } from './detection.rules';
import { RedisRuleStore, RuleStore } from './rule.store';
import { databaseLookup } from './rule.lookup';
import { detectionRepository } from '../../models/detection.repository';
import { webhookService } from '../../services/webhook.service';
import { logger } from '../../config/logger';

// What the engine needs to save an alert and notify the customer. Passed in so tests
// (and backtests) can use fakes instead of a real database and HTTP calls.
export interface DetectionDeps {
  saveDetection: (data: Omit<TriggerResult, 'cooldownKey' | 'cooldownSeconds'> & { tenantId: string; triggeredAt: Date }) => Promise<any>;
  fireWebhook: (tenantId: string, detection: any) => Promise<void>;
}

// The rules to run for one workspace: a fixed list (tests) or looked up per workspace
// (the live worker, which reads each workspace's own rules from the database).
export type RulesProvider = (tenantId: string) => Promise<DetectionRule[]>;

const defaultDeps: DetectionDeps = {
  saveDetection: data => detectionRepository.saveDetection(data),
  fireWebhook: (tenantId, detection) => webhookService.fire(tenantId, detection),
};

function isRuleStore(x: Redis | RuleStore): x is RuleStore {
  return typeof (x as RuleStore).claimCooldown === 'function';
}

// The cooldown is measured in EVENT time rather than wall-clock time (see RuleStore.claimCooldown).
//
// Why event time: when history is imported, days of events arrive within minutes. A
// wall-clock cooldown ("quiet for 15 real minutes") would then silence every later attack by
// the same actor in the import. Instead the store remembers the event time of the last alert,
// and a new alert is allowed once the events are far enough apart.

export class DetectionEngine {
  private store: RuleStore;

  constructor(
    // Redis for live work, or any RuleStore (a backtest passes an in-memory one).
    redisOrStore: Redis | RuleStore,
    private rules: DetectionRule[] | RulesProvider = detectionRules,
    private deps: DetectionDeps = defaultDeps,
    private lookup: RuleLookup = databaseLookup,
  ) {
    this.store = isRuleStore(redisOrStore) ? redisOrStore : new RedisRuleStore(redisOrStore);
  }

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
      store: this.store,
      lookup: this.lookup,
      tenantId: event.tenantId,
      actor: event.actor,
      eventId: event.id,
      occurredAt: event.occurredAt ?? new Date(),
    };

    const rules = typeof this.rules === 'function' ? await this.rules(event.tenantId) : this.rules;
    const activeRules = rules.filter(rule => rule.enabled);
    let anyRuleFailed = false;

    for (const rule of activeRules) {
      try {
        const triggerResult = await rule.evaluate(event, context);
        if (!triggerResult) continue;

        const { cooldownKey, cooldownSeconds, ...detection } = triggerResult;
        const eventTime = context.occurredAt.getTime();
        const cooldownMs = cooldownSeconds * 1000;

        const previous = await this.store.claimCooldown(cooldownKey, eventTime, cooldownMs);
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
          await this.store.restoreCooldown(cooldownKey, previous, cooldownMs);
          throw saveError;
        }

        logger.info({ actor: detection.actor, tenantId: event.tenantId }, `🚨 Detection Triggered: ${rule.name}`);

        // Fire webhook asynchronously — failures are logged but never block detection saving.
        // Not awaited, so the .catch is what stops a failure becoming an unhandled
        // rejection (which would stop the worker process).
        this.deps.fireWebhook(event.tenantId, saved).catch(err =>
          logger.error({ err, tenantId: event.tenantId }, 'Webhook could not be sent'));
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
