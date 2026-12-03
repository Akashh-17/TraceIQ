import { api, refreshAccessToken } from './axios';
import { useAuthStore } from '../store/auth.store';

// ── Shapes (mirror traceIQ-backend/src/modules/ai/run.serialize.ts) ──────────────────

export interface Claim {
  text: string;
  evidenceEventIds: string[];
  absence?: boolean; // "nothing was found": has no event to cite
}

export interface CitedEvent {
  id: string;
  actor: string;
  action: string;
  resourceType: string;
  resourceId: string;
  sourceService: string;
  createdAt: string;
}

export type StepKind = 'plan' | 'tool' | 'report' | 'verify';

export interface Step {
  id: string;
  kind: StepKind;
  label: string;
  status: 'ok' | 'error';
  detail?: string;
  ms: number;
}

export interface Verification {
  checked: number;
  kept: number;
  dropped: { text: string; reason: string }[];
  citationsRemoved: number;
  eventsAvailable: number;
}

export interface InvestigationRun {
  id: string;
  threadId: string;
  incidentId: string | null;
  query: string;
  actor: string | null;
  status: 'RUNNING' | 'COMPLETE' | 'FAILED';
  summary: string;
  findings: Claim[];
  recommendations: string[];
  evidenceEventIds: string[];
  evidence: CitedEvent[];
  toolCalls: { name: string; args: unknown }[];
  plan: string[];
  steps: Step[];
  verification: Verification | null;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
}

export interface RunFilter { incidentId?: string; actor?: string; threadId?: string; cursor?: string; limit?: number }
export interface RunInput { query: string; actor?: string | null; incidentId?: string; threadId?: string }

// What the server sends while a run is going (server-sent events).
export type StreamEvent =
  | { type: 'run'; id: string; threadId: string }
  | { type: 'plan'; steps: string[] }
  | { type: 'step_start'; id: string; kind: StepKind; label: string }
  | { type: 'step_end'; step: Step }
  | { type: 'done'; run: InvestigationRun }
  | { type: 'error'; message: string };

export const investigationsApi = {
  list: async (params: RunFilter = {}) => {
    const { data } = await api.get('/api/v1/ai/investigate/history', { params });
    return data as { data: InvestigationRun[]; meta: { hasMore: boolean; nextCursor?: string } };
  },
  get: async (id: string) => {
    const { data } = await api.get(`/api/v1/ai/investigate/${id}`);
    return data.data as InvestigationRun;
  },
};

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

async function openStream(input: RunInput, signal?: AbortSignal, retried = false): Promise<Response> {
  const res = await fetch(`${API_URL}/api/v1/ai/investigate/stream`, {
    method: 'POST',
    credentials: 'include',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${useAuthStore.getState().token ?? ''}`,
    },
    body: JSON.stringify({ ...input, actor: input.actor ?? undefined }),
  });
  // An expired access token: refresh once (the same shared refresh axios uses) and retry.
  if (res.status === 401 && !retried) {
    await refreshAccessToken();
    return openStream(input, signal, true);
  }
  return res;
}

/**
 * Starts an investigation and hands each event to `onEvent` as it arrives. (EventSource can't
 * POST or send an Authorization header, so this reads the response stream directly.)
 * Resolves when the stream ends; rejects with a readable message if it could not start.
 */
export async function streamInvestigation(input: RunInput, onEvent: (e: StreamEvent) => void, signal?: AbortSignal): Promise<void> {
  const res = await openStream(input, signal);

  if (!res.ok || !res.body) {
    let message = 'The investigation could not be started. Try again in a moment.';
    try { message = (await res.json()).message ?? message; } catch { /* not JSON */ }
    throw new Error(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // Events are separated by a blank line; a chunk can hold several, or half of one.
    let end: number;
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = block.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('');
      if (!data) continue; // a keep-alive comment
      try { onEvent(JSON.parse(data) as StreamEvent); } catch { /* ignore a malformed event */ }
    }
  }
}
