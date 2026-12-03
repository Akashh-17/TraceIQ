import Redis from 'ioredis';
import { DetectionRule } from './detection.types';
import { ruleDefinitionSchema } from './rule.schema';
import { compileRule } from './rule.evaluator';
import { ruleRepository } from '../../models/rule.repository';
import { logger } from '../../config/logger';

// =============================================================================
// The live worker's source of rules.
// =============================================================================
// Rules live in Postgres, and the API (a different process) edits them. The worker must pick
// up an edit without a restart, but it can't hit the database for every event. So: every
// change bumps a counter in Redis (rules:version:<tenant>). The worker reads that counter on
// each event (one cheap GET) and only reloads a workspace's rules when the counter moved.

const versionKey = (tenantId: string) => `rules:version:${tenantId}`;

/** Called by the API after any rule is created, changed or deleted. */
export async function announceRulesChanged(redis: Redis, tenantId: string): Promise<void> {
  await redis.incr(versionKey(tenantId));
}

export class RuleCatalog {
  private cache = new Map<string, { version: string; rules: DetectionRule[] }>();

  constructor(private redis: Redis) {}

  async getRules(tenantId: string): Promise<DetectionRule[]> {
    // Read the version BEFORE loading. If a rule changes in between, we cache the newer rules
    // under the older version, and the next event simply reloads once more.
    const version = (await this.redis.get(versionKey(tenantId))) ?? '0';
    const hit = this.cache.get(tenantId);
    if (hit && hit.version === version) return hit.rules;

    await ruleRepository.ensureDefaults(tenantId);
    const stored = await ruleRepository.list(tenantId);
    const rules: DetectionRule[] = [];
    for (const row of stored) {
      // A damaged row must never stop detection for everything else.
      const definition = ruleDefinitionSchema.safeParse(row.definition);
      if (!definition.success) {
        logger.error({ tenantId, rule: row.key }, 'Rule definition is invalid; skipping this rule');
        continue;
      }
      rules.push(compileRule({
        id: row.id, key: row.key, title: row.title, description: row.description,
        severity: row.severity, enabled: row.enabled, version: row.version, definition: definition.data,
      }));
    }
    this.cache.set(tenantId, { version, rules });
    return rules;
  }
}
