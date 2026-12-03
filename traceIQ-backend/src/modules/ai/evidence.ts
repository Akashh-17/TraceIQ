import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import type { Claim, ReportDraft, Verification } from './agent.types';

/**
 * Every audit-event ID the tools actually returned in this investigation. The model is
 * asked to cite event IDs, but a model can invent plausible-looking IDs, so only IDs that
 * really appeared in a tool result are kept.
 */
export function eventIdsInToolResults(messages: BaseMessage[]): Set<string> {
  const ids = new Set<string>();
  for (const m of messages) {
    if (m._getType() !== 'tool' || typeof m.content !== 'string') continue;
    let data: unknown;
    try { data = JSON.parse(m.content); } catch { continue; }
    // exact_search / semantic_search / get_timeline return { events: [{ id, ... }] }
    const events = (data as { events?: { id?: unknown }[] })?.events;
    if (Array.isArray(events)) events.forEach(e => { if (typeof e?.id === 'string') ids.add(e.id); });
    // get_detections returns detections, each listing the events that triggered it
    if (Array.isArray(data)) {
      data.forEach((d: { supportingEventIds?: unknown }) => {
        if (Array.isArray(d?.supportingEventIds)) d.supportingEventIds.forEach(id => typeof id === 'string' && ids.add(id));
      });
    }
  }
  return ids;
}

// The tools the investigator called, in order, with their arguments: a record of HOW the
// answer was reached, saved with the report for review and debugging.
export function toolCallsMade(messages: BaseMessage[]) {
  return messages
    .filter((m): m is AIMessage => m instanceof AIMessage)
    .flatMap(m => (m.tool_calls ?? []).map(tc => ({ name: tc.name, args: tc.args })));
}

/**
 * The verifier. The reporter is an LLM, so it can state things the data doesn't support.
 * This is plain code, not a second LLM: a claim stays only if it cites at least one audit
 * event that a tool really returned in this run. Invented IDs are stripped, and a claim
 * left with nothing behind it is dropped (and shown as dropped, not silently deleted).
 * "Nothing was found" claims have no event to cite, so they pass if the agent searched at all.
 */
export function verifyReport(
  draft: ReportDraft,
  knownEventIds: Set<string>,
  toolsCalled: number,
): { findings: Claim[]; evidenceEventIds: string[]; verification: Verification } {
  const kept: Claim[] = [];
  const dropped: Verification['dropped'] = [];
  let citationsRemoved = 0;

  for (const claim of draft.findings ?? []) {
    const text = (claim.text ?? '').trim();
    if (!text) continue;
    const cited = [...new Set(claim.evidenceEventIds ?? [])];
    const real = cited.filter(id => knownEventIds.has(id));
    citationsRemoved += cited.length - real.length;

    if (real.length > 0) {
      kept.push({ text, evidenceEventIds: real });
    } else if (claim.absence && toolsCalled > 0) {
      kept.push({ text, evidenceEventIds: [], absence: true });
    } else {
      dropped.push({
        text,
        reason: cited.length > 0 ? 'cited events that do not exist in the results' : 'cites no event from your audit log',
      });
    }
  }

  const evidenceEventIds = [...new Set(kept.flatMap(c => c.evidenceEventIds))];
  return {
    findings: kept,
    evidenceEventIds,
    verification: {
      checked: kept.length + dropped.length,
      kept: kept.length,
      dropped,
      citationsRemoved,
      eventsAvailable: knownEventIds.size,
    },
  };
}
