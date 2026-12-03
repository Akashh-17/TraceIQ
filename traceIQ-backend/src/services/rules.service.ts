import { randomBytes } from 'node:crypto';
import { DetectionSeverity } from '@prisma/client';
import { ruleRepository } from '../models/rule.repository';
import { redisClient } from '../config/redis';
import { AppError } from '../middlewares/errorHandler';
import { RULE_LIBRARY } from '../modules/detection/rule.library';
import { announceRulesChanged } from '../modules/detection/rule.catalog';
import { backtestRule } from '../modules/detection/backtest';
import { RuleBody, RuleDefinition, RuleUpdate, ruleDefinitionSchema } from '../modules/detection/rule.schema';

const MAX_RULES_PER_TENANT = 50;
const DAY_MS = 24 * 3600 * 1000;

// "Off-hours export" → "OFF_HOURS_EXPORT_3FA9": a readable, unique key for a custom rule.
function customKey(title: string): string {
  const slug = title.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'RULE';
  return `CUSTOM_${slug}_${randomBytes(2).toString('hex').toUpperCase()}`;
}

export class RulesService {
  /** The workspace's rules, with how often each fired in the last 7 days. */
  async list(tenantId: string) {
    await ruleRepository.ensureDefaults(tenantId);
    const [rules, stats] = await Promise.all([
      ruleRepository.list(tenantId),
      ruleRepository.fireStats(tenantId, new Date(Date.now() - 7 * DAY_MS)),
    ]);
    return rules.map(rule => ({
      id: rule.id,
      key: rule.key,
      title: rule.title,
      description: rule.description,
      severity: rule.severity,
      tactic: rule.tactic,
      enabled: rule.enabled,
      builtin: rule.builtin,
      definition: rule.definition,
      version: rule.version,
      updatedAt: rule.updatedAt,
      firedLast7Days: stats.recent.get(rule.key) ?? 0,
      lastFiredAt: stats.last.get(rule.key) ?? null,
    }));
  }

  /** The ready-made rules, marked with which ones this workspace already has. */
  async library(tenantId: string) {
    const have = new Set((await ruleRepository.list(tenantId)).map(r => r.key));
    return RULE_LIBRARY.map(rule => ({ ...rule, installed: have.has(rule.key) }));
  }

  async create(tenantId: string, input: { templateId: string } | RuleBody) {
    await ruleRepository.ensureDefaults(tenantId);
    if ((await ruleRepository.count(tenantId)) >= MAX_RULES_PER_TENANT) {
      throw new AppError(`A workspace can have at most ${MAX_RULES_PER_TENANT} rules. Delete one you no longer need.`, 409);
    }

    let created;
    if ('templateId' in input) {
      const template = RULE_LIBRARY.find(r => r.key === input.templateId);
      if (!template) throw new AppError('That library rule does not exist', 404);
      if (await ruleRepository.findByKey(tenantId, template.key)) {
        throw new AppError('This rule has already been added', 409);
      }
      created = await ruleRepository.create({
        tenantId, key: template.key, title: template.title, description: template.description,
        severity: template.severity, tactic: template.tactic ?? null, enabled: true, definition: template.definition,
      });
    } else {
      created = await ruleRepository.create({
        tenantId, key: customKey(input.title), title: input.title, description: input.description,
        severity: input.severity, tactic: input.tactic ?? null, enabled: input.enabled ?? true, definition: input.definition,
      });
    }
    await announceRulesChanged(redisClient, tenantId);
    return created;
  }

  async update(tenantId: string, id: string, patch: RuleUpdate) {
    const rule = await ruleRepository.findById(tenantId, id);
    if (!rule) throw new AppError('Rule not found', 404);
    const updated = await ruleRepository.update(id, {
      ...(patch.title !== undefined && { title: patch.title }),
      ...(patch.description !== undefined && { description: patch.description }),
      ...(patch.severity !== undefined && { severity: patch.severity as DetectionSeverity }),
      ...(patch.tactic !== undefined && { tactic: patch.tactic }),
      ...(patch.enabled !== undefined && { enabled: patch.enabled }),
      ...(patch.definition !== undefined && { definition: patch.definition, bumpVersion: true }), // new logic starts with clean state
    });
    await announceRulesChanged(redisClient, tenantId);
    return updated;
  }

  async remove(tenantId: string, id: string) {
    const rule = await ruleRepository.findById(tenantId, id);
    if (!rule) throw new AppError('Rule not found', 404);
    if (rule.builtin) throw new AppError('The default rules can be switched off but not deleted', 409);
    await ruleRepository.delete(id);
    await announceRulesChanged(redisClient, tenantId);
  }

  /** Replays a saved rule, or a draft that isn't saved yet, over the last `days` of events. */
  async backtest(
    tenantId: string,
    input: { days: number; ruleId?: string; draft?: { title: string; severity: DetectionSeverity; definition: RuleDefinition } },
  ) {
    if (input.draft) {
      return backtestRule({
        tenantId, days: input.days,
        rule: { key: 'DRAFT', title: input.draft.title, description: '', severity: input.draft.severity, enabled: true, definition: input.draft.definition },
      });
    }
    const rule = await ruleRepository.findById(tenantId, input.ruleId!);
    if (!rule) throw new AppError('Rule not found', 404);
    const definition = ruleDefinitionSchema.safeParse(rule.definition);
    if (!definition.success) throw new AppError('This rule\'s definition is damaged. Edit and save it again.', 422);
    return backtestRule({
      tenantId, days: input.days,
      rule: { id: rule.id, key: rule.key, title: rule.title, description: rule.description, severity: rule.severity, enabled: true, version: rule.version, definition: definition.data },
    });
  }
}

export const rulesService = new RulesService();
