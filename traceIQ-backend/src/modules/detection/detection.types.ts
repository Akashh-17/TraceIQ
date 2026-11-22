import { DetectionSeverity } from '@prisma/client';
import Redis from 'ioredis';

// Represents the incoming event data from the BullMQ queue
export interface AuditEventJobData {
  tenantId: string;
  actor: string;
  action: string;
  resourceType: string;
  resourceId: string;
  sourceService: string;
  metadata?: Record<string, any>;
  id?: string;        // The generated event ID
  occurredAt?: Date;  // When TraceIQ received the event — rules judge time by this, not "now"
}

export interface DetectionContext {
  redisClient: Redis;
  tenantId: string;
  actor: string;
  eventId: string;   // The ID of the event currently being processed
  occurredAt: Date;  // The event's timestamp
}

export interface TriggerResult {
  ruleName: string;
  ruleDescription: string;
  severity: DetectionSeverity;
  actor: string;
  supportingEventIds: string[];
  metadata?: Record<string, any>;
  // After an alert, the same rule stays quiet for this actor until the cooldown ends,
  // so one attack produces one alert instead of dozens. The engine manages the key.
  cooldownKey: string;
  cooldownSeconds: number;
}

export interface DetectionRule {
  name: string;
  description: string;
  severity: DetectionSeverity;
  enabled: boolean;
  // Evaluates the event. Returns TriggerResult if triggered, null otherwise.
  evaluate: (event: AuditEventJobData, ctx: DetectionContext) => Promise<TriggerResult | null>;
}
