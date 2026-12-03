import { detectionRepository } from '../models/detection.repository';
import { DetectionQueryDto } from '../types/query.types';
import { riskService } from './risk.service';
import { DetectionStatus } from '@prisma/client';

export class DetectionService {
  /**
   * Retrieves a paginated list of detections for a tenant.
   */
  async queryDetections(query: DetectionQueryDto, tenantId: string) {
    // We request limit + 1 to detect if there is a next page
    const limit = query.limit;
    const fetchLimit = limit + 1;

    const detections = await detectionRepository.findMany({
      tenantId,
      actor:     query.actor,
      severity:  query.severity,
      status:    query.status,
      fromDate:  query.from,
      toDate:    query.to,
      cursor:    query.cursor,
      limit:     fetchLimit,
    });

    // Check if we got more items than requested
    const hasMore = detections.length > limit;
    
    // If so, slice off the extra item before returning
    const results = hasMore ? detections.slice(0, limit) : detections;

    // The cursor for the next page is the ID of the last item in this page — only when there
    // IS a next page; otherwise the UI would offer "Next" and show an empty page.
    const nextCursor = hasMore ? results[results.length - 1].id : null;

    // Each alert carries its person's current risk score, so the list can show who matters most.
    const risks = await riskService.forActors(tenantId, results.map(d => d.actor));
    const withRisk = results.map(d => ({ ...d, actorRisk: risks.get(d.actor) ?? { score: 0, band: 'LOW' } }));

    return { detections: withRisk, nextCursor, hasMore };
  }

  /**
   * Updates a detection's status.
   */
  async updateStatus(id: string, tenantId: string, status: DetectionStatus) {
    const updated = await detectionRepository.updateStatus(id, tenantId, status);
    return updated;
  }

  /**
   * Counts per severity and per status — e.g. the "open alerts" badge in the sidebar.
   */
  async summary(tenantId: string) {
    return detectionRepository.countBySeverityAndStatus(tenantId);
  }
}

export const detectionService = new DetectionService();
