import { DetectionSeverity, IncidentResolution, IncidentStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/errorHandler';
import { INCIDENT_WINDOW_MS, maxSeverity, pickIncident } from '../modules/detection/incident.correlate';
import type { SaveDetectionInput } from './detection.repository';

// Roles that can triage (they hold MANAGE_DETECTIONS), so they are who a case can be assigned to.
export const TRIAGE_ROLES: Role[] = ['SUPER_ADMIN', 'TENANT_ADMIN', 'ANALYST'];

export interface Actor { id: string; email: string }

export type IncidentListFilter = {
  tenantId: string;
  status?: IncidentStatus | 'ACTIVE';
  actor?: string;
  assigneeId?: string;
  limit: number;
  cursor?: string;
};

export class IncidentRepository {
  /**
   * Saves a new alert AND files it under the right incident, in one transaction.
   *
   * Two workers can raise alerts for the same person at the same moment (they run in
   * parallel). Without care both would see "no open incident" and each start one. A
   * Postgres advisory lock, held until the transaction ends, makes them take turns per
   * workspace: the second one then finds the first one's incident and joins it. Alerts are
   * rare compared with events, so serialising them costs nothing noticeable.
   */
  async saveAlert(data: SaveDetectionInput) {
    const at = data.triggeredAt ?? new Date();

    return prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${'incidents:' + data.tenantId}))) AS locked`;

      const candidates = await tx.incident.findMany({
        where: {
          tenantId: data.tenantId,
          actor: data.actor,
          status: { in: ['OPEN', 'INVESTIGATING'] },
          firstAlertAt: { lte: new Date(at.getTime() + INCIDENT_WINDOW_MS) },
          lastAlertAt: { gte: new Date(at.getTime() - INCIDENT_WINDOW_MS) },
        },
      });
      const home = pickIncident(candidates, at);

      let incident;
      if (home) {
        incident = await tx.incident.update({
          where: { id: home.id },
          data: {
            severity: maxSeverity(home.severity, data.severity),
            firstAlertAt: at < home.firstAlertAt ? at : home.firstAlertAt,
            lastAlertAt: at > home.lastAlertAt ? at : home.lastAlertAt,
          },
        });
      } else {
        const latest = await tx.incident.aggregate({ where: { tenantId: data.tenantId }, _max: { number: true } });
        incident = await tx.incident.create({
          data: {
            tenantId: data.tenantId,
            number: (latest._max.number ?? 0) + 1,
            actor: data.actor,
            severity: data.severity,
            firstAlertAt: at,
            lastAlertAt: at,
          },
        });
      }

      const detection = await tx.detection.create({
        data: {
          ruleName: data.ruleName,
          ruleDescription: data.ruleDescription,
          severity: data.severity,
          actor: data.actor,
          tenantId: data.tenantId,
          supportingEventIds: data.supportingEventIds,
          metadata: data.metadata || {},
          triggeredAt: at,
          incidentId: incident.id,
          // Someone is already working this case, so a new alert in it starts as "being looked at".
          status: incident.status === 'INVESTIGATING' ? 'ACKNOWLEDGED' : 'OPEN',
        },
      });

      await tx.incidentActivity.create({
        data: {
          incidentId: incident.id,
          tenantId: data.tenantId,
          type: home ? 'ALERT_ADDED' : 'OPENED',
          data: { detectionId: detection.id, ruleName: data.ruleName, severity: data.severity },
        },
      });

      return detection;
    }, { timeout: 15_000 });
  }

  async list(f: IncidentListFilter) {
    return prisma.incident.findMany({
      where: {
        tenantId: f.tenantId,
        ...(f.status === 'ACTIVE' ? { status: { in: ['OPEN', 'INVESTIGATING'] as IncidentStatus[] } } : f.status ? { status: f.status } : {}),
        ...(f.actor && { actor: f.actor }),
        ...(f.assigneeId && { assigneeId: f.assigneeId }),
      },
      include: {
        assignee: { select: { id: true, email: true } },
        detections: { select: { ruleName: true, severity: true } },
      },
      // id breaks ties so cursor pages are stable.
      orderBy: [{ lastAlertAt: 'desc' }, { id: 'desc' }],
      take: f.limit,
      ...(f.cursor && { skip: 1, cursor: { id: f.cursor } }),
    });
  }

  async counts(tenantId: string) {
    const rows = await prisma.incident.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } });
    const get = (s: IncidentStatus) => rows.find(r => r.status === s)?._count._all ?? 0;
    return { open: get('OPEN'), investigating: get('INVESTIGATING'), resolved: get('RESOLVED') };
  }

  async findDetail(tenantId: string, id: string) {
    return prisma.incident.findFirst({
      where: { id, tenantId },
      include: {
        assignee: { select: { id: true, email: true } },
        detections: { orderBy: [{ triggeredAt: 'asc' }, { id: 'asc' }] },
        activity: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    });
  }

  // The raw events behind an incident's alerts, oldest first. Only this workspace's events.
  async eventsByIds(tenantId: string, ids: string[]) {
    if (ids.length === 0) return [];
    return prisma.auditEvent.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, actor: true, action: true, resourceType: true, resourceId: true, sourceService: true, metadata: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async assignableUsers(tenantId: string) {
    return prisma.user.findMany({
      where: { tenantId, role: { in: TRIAGE_ROLES } },
      select: { id: true, email: true, role: true },
      orderBy: { email: 'asc' },
    });
  }

  /**
   * Moves an incident to a new status and keeps its alerts in step, so the Alerts list never
   * contradicts the case: investigating marks open alerts "acknowledged", resolving resolves
   * them all, and re-opening puts them back to open.
   */
  async transition(tenantId: string, id: string, to: IncidentStatus, resolution: IncidentResolution | undefined, by: Actor) {
    return prisma.$transaction(async tx => {
      const current = await tx.incident.findFirst({ where: { id, tenantId } });
      if (!current) throw new AppError('Incident not found', 404);
      if (current.status === to) throw new AppError(`This incident is already ${to.toLowerCase()}`, 409);
      if (to === 'RESOLVED' && !resolution) throw new AppError('Say how it ended: confirmed or a false positive', 400);

      const updated = await tx.incident.update({
        where: { id },
        data: {
          status: to,
          resolution: to === 'RESOLVED' ? resolution! : null,
          resolvedAt: to === 'RESOLVED' ? new Date() : null,
        },
      });

      if (to === 'INVESTIGATING') {
        await tx.detection.updateMany({ where: { incidentId: id, status: 'OPEN' }, data: { status: 'ACKNOWLEDGED' } });
      } else if (to === 'RESOLVED') {
        await tx.detection.updateMany({ where: { incidentId: id, status: { not: 'RESOLVED' } }, data: { status: 'RESOLVED' } });
      } else {
        await tx.detection.updateMany({ where: { incidentId: id, status: { not: 'OPEN' } }, data: { status: 'OPEN' } });
      }

      await tx.incidentActivity.create({
        data: {
          incidentId: id, tenantId, type: 'STATUS_CHANGED', userId: by.id, userEmail: by.email,
          data: { from: current.status, to, ...(resolution && to === 'RESOLVED' && { resolution }) },
        },
      });
      return updated;
    });
  }

  async assign(tenantId: string, id: string, assignee: { id: string; email: string } | null, by: Actor) {
    return prisma.$transaction(async tx => {
      const current = await tx.incident.findFirst({ where: { id, tenantId } });
      if (!current) throw new AppError('Incident not found', 404);
      if ((current.assigneeId ?? null) === (assignee?.id ?? null)) return current;

      const updated = await tx.incident.update({ where: { id }, data: { assigneeId: assignee?.id ?? null } });
      await tx.incidentActivity.create({
        data: {
          incidentId: id, tenantId, type: 'ASSIGNED', userId: by.id, userEmail: by.email,
          data: { assignee: assignee?.email ?? null },
        },
      });
      return updated;
    });
  }

  async addNote(tenantId: string, id: string, body: string, by: Actor) {
    const exists = await prisma.incident.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!exists) throw new AppError('Incident not found', 404);
    return prisma.incidentActivity.create({
      data: { incidentId: id, tenantId, type: 'NOTE', userId: by.id, userEmail: by.email, data: { body } as Prisma.InputJsonValue },
    });
  }

  // The tenant's alerts that belong to no incident yet (alerts raised before incidents existed).
  async alertsWithoutIncident(tenantId: string, take = 500) {
    return prisma.detection.findMany({
      where: { tenantId, incidentId: null },
      orderBy: [{ triggeredAt: 'asc' }, { id: 'asc' }],
      take,
    });
  }

  async tenantsWithUnfiledAlerts() {
    const rows = await prisma.detection.groupBy({ by: ['tenantId'], where: { incidentId: null } });
    return rows.map(r => r.tenantId);
  }

  // Files an alert that already exists under an incident (used once, to bring old alerts along).
  async fileExistingAlert(alert: { id: string; tenantId: string; actor: string; severity: DetectionSeverity; status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED'; triggeredAt: Date; ruleName: string }) {
    const at = alert.triggeredAt;
    return prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${'incidents:' + alert.tenantId}))) AS locked`;

      // For old alerts the status is a fact (the analyst already dealt with it), so a
      // resolved alert may join a resolved incident of the same stretch of time.
      const resolved = alert.status === 'RESOLVED';
      const candidates = await tx.incident.findMany({
        where: {
          tenantId: alert.tenantId, actor: alert.actor,
          status: resolved ? 'RESOLVED' : { in: ['OPEN', 'INVESTIGATING'] },
          firstAlertAt: { lte: new Date(at.getTime() + INCIDENT_WINDOW_MS) },
          lastAlertAt: { gte: new Date(at.getTime() - INCIDENT_WINDOW_MS) },
        },
      });
      const home = pickIncident(candidates, at);

      let incidentId: string;
      if (home) {
        await tx.incident.update({
          where: { id: home.id },
          data: {
            severity: maxSeverity(home.severity, alert.severity),
            firstAlertAt: at < home.firstAlertAt ? at : home.firstAlertAt,
            lastAlertAt: at > home.lastAlertAt ? at : home.lastAlertAt,
          },
        });
        incidentId = home.id;
      } else {
        const latest = await tx.incident.aggregate({ where: { tenantId: alert.tenantId }, _max: { number: true } });
        const created = await tx.incident.create({
          data: {
            tenantId: alert.tenantId, number: (latest._max.number ?? 0) + 1, actor: alert.actor,
            severity: alert.severity, firstAlertAt: at, lastAlertAt: at,
            status: resolved ? 'RESOLVED' : alert.status === 'ACKNOWLEDGED' ? 'INVESTIGATING' : 'OPEN',
            ...(resolved && { resolvedAt: at }),
          },
        });
        incidentId = created.id;
      }

      await tx.detection.update({ where: { id: alert.id }, data: { incidentId } });
      await tx.incidentActivity.create({
        data: {
          incidentId, tenantId: alert.tenantId, type: home ? 'ALERT_ADDED' : 'OPENED', createdAt: at,
          data: { detectionId: alert.id, ruleName: alert.ruleName, severity: alert.severity },
        },
      });
    }, { timeout: 15_000 });
  }
}

export const incidentRepository = new IncidentRepository();
