import { DetectionSeverity, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { DEFAULT_RULES } from '../modules/detection/rule.library';

export class RuleRepository {
  /**
   * Gives a workspace its default rules the first time they are needed. Safe to call from
   * several places at once: the (tenant, key) unique index plus skipDuplicates means two
   * callers can't create the same rule twice.
   */
  async ensureDefaults(tenantId: string) {
    const existing = await prisma.detectionRule.count({ where: { tenantId, builtin: true } });
    if (existing > 0) return;
    await prisma.detectionRule.createMany({
      data: DEFAULT_RULES.map(rule => ({
        tenantId,
        key: rule.key,
        title: rule.title,
        description: rule.description,
        severity: rule.severity,
        tactic: rule.tactic ?? null,
        builtin: true,
        definition: rule.definition as Prisma.InputJsonValue,
      })),
      skipDuplicates: true,
    });
  }

  async list(tenantId: string) {
    return prisma.detectionRule.findMany({
      where: { tenantId },
      orderBy: [{ builtin: 'desc' }, { createdAt: 'asc' }, { key: 'asc' }],
    });
  }

  async count(tenantId: string) {
    return prisma.detectionRule.count({ where: { tenantId } });
  }

  async findById(tenantId: string, id: string) {
    return prisma.detectionRule.findFirst({ where: { id, tenantId } });
  }

  async findByKey(tenantId: string, key: string) {
    return prisma.detectionRule.findUnique({ where: { tenantId_key: { tenantId, key } } });
  }

  async create(data: {
    tenantId: string; key: string; title: string; description: string; severity: DetectionSeverity;
    tactic?: string | null; enabled?: boolean; definition: unknown;
  }) {
    return prisma.detectionRule.create({
      data: { ...data, tactic: data.tactic ?? null, definition: data.definition as Prisma.InputJsonValue },
    });
  }

  async update(id: string, data: {
    title?: string; description?: string; severity?: DetectionSeverity; tactic?: string | null;
    enabled?: boolean; definition?: unknown; bumpVersion?: boolean;
  }) {
    const { bumpVersion, definition, ...rest } = data;
    return prisma.detectionRule.update({
      where: { id },
      data: {
        ...rest,
        ...(definition !== undefined && { definition: definition as Prisma.InputJsonValue }),
        ...(bumpVersion && { version: { increment: 1 } }),
      },
    });
  }

  async delete(id: string) {
    await prisma.detectionRule.delete({ where: { id } });
  }

  /** How many alerts each rule raised since `since`, and when it last fired (any time). */
  async fireStats(tenantId: string, since: Date) {
    const [recent, last] = await Promise.all([
      prisma.detection.groupBy({
        by: ['ruleName'],
        where: { tenantId, triggeredAt: { gte: since } },
        _count: { _all: true },
      }),
      prisma.detection.groupBy({
        by: ['ruleName'],
        where: { tenantId },
        _max: { triggeredAt: true },
      }),
    ]);
    return {
      recent: new Map(recent.map(r => [r.ruleName, r._count._all])),
      last: new Map(last.map(r => [r.ruleName, r._max.triggeredAt])),
    };
  }
}

export const ruleRepository = new RuleRepository();
