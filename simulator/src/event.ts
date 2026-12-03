// One event in exactly the shape TraceIQ's API accepts (POST /api/v1/events).

export interface ApiEvent {
  actor: string;
  action: string;
  resource_type: string;
  resource_id: string;
  source_service: string;
  metadata?: Record<string, unknown>;
  occurred_at: string; // ISO 8601, UTC
  // A unique string for this event. If a request is retried after its response was lost,
  // TraceIQ maps the same key to the same event, so the retry can't store it twice.
  idempotency_key?: string;
}

// Builds one event at a moment in time (milliseconds since 1970, UTC).
export function makeEvent(
  actor: string, atMs: number, action: string, service: string,
  resourceType: string, resourceId: string, metadata?: Record<string, unknown>,
): ApiEvent {
  return {
    actor,
    action,
    resource_type: resourceType,
    resource_id: resourceId,
    source_service: service,
    ...(metadata && { metadata }),
    occurred_at: new Date(atMs).toISOString(),
  };
}

// Hands out unique resource IDs (txn_1, txn_2, ...) for the whole dataset.
export function createIdCounter() {
  const counts = new Map<string, number>();
  return (prefix: string): string => {
    const next = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, next);
    return `${prefix}_${next}`;
  };
}

export type NextId = ReturnType<typeof createIdCounter>;
