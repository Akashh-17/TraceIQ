import type { RunnableConfig } from '@langchain/core/runnables';
import type { InvestigationState } from '../graph/investigation.state';
import { runtimeOf, track } from '../runtime';
import { eventIdsInToolResults, toolCallsMade, verifyReport } from '../evidence';

/**
 * Checks the report against the data. Findings that don't cite a real event from this run are
 * removed, invented citations are stripped, and what was removed is recorded so the reader can
 * see the check happened. Deterministic code on purpose: a model grading its own homework is
 * not a check.
 */
export const verifierNode = async (state: InvestigationState, config?: RunnableConfig): Promise<Partial<InvestigationState>> => {
  const rt = runtimeOf(config);
  const draft = state.draft;
  if (!draft) throw new Error('Nothing to verify: the reporter produced no draft');

  const calls = toolCallsMade(state.messages);
  const checked = await track(rt, 'verify', 'Checking claims against your events', async () => {
    const result = verifyReport(draft, eventIdsInToolResults(state.messages), calls.length);
    const { kept, checked: total, dropped } = result.verification;
    const detail = total === 0
      ? 'No claims to check'
      : dropped.length === 0 ? `All ${total} claims backed by events` : `${kept} of ${total} claims backed by events; ${dropped.length} removed`;
    return { value: result, detail };
  });

  return {
    finalReport: {
      summary: draft.summary,
      findings: checked.findings,
      recommendations: draft.recommendations ?? [],
      evidenceEventIds: checked.evidenceEventIds,
      toolCalls: calls,
      verification: checked.verification,
    },
  };
};
