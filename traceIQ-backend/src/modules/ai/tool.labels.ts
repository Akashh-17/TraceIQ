// The agent's tool calls in plain words, for the live trace and the saved record.

type Args = Record<string, unknown>;
const s = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

export function describeToolCall(name: string, args: Args = {}): string {
  switch (name) {
    case 'get_detections': return `Reading alerts for ${s(args['actor']) ?? 'the person'}`;
    case 'get_timeline': return `Building a timeline for ${s(args['actor']) ?? 'the person'}`;
    case 'exact_search': {
      const what = [s(args['action']), s(args['actor'])].filter(Boolean).join(' by ');
      return what ? `Searching events: ${what}` : 'Searching events';
    }
    case 'semantic_search': return `Searching by meaning: “${s(args['concept']) ?? '…'}”`;
    default: return `Running ${name}`;
  }
}

// A one-line summary of what a tool returned ("14 events, more available").
export function summarizeToolResult(name: string, content: string): string {
  let data: unknown;
  try { data = JSON.parse(content); } catch { return 'Returned text'; }
  if (Array.isArray(data)) return `${data.length} ${data.length === 1 ? 'alert' : 'alerts'}`;
  const d = data as { events?: unknown[]; returned?: number; moreAvailable?: boolean; note?: string };
  if (Array.isArray(d?.events)) {
    const n = d.events.length;
    const base = `${n} ${n === 1 ? 'event' : 'events'}`;
    return d.moreAvailable ? `${base}, more available` : base;
  }
  return name === 'get_detections' ? 'No alerts' : 'Done';
}
