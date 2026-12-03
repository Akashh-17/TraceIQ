import type { RunnableConfig } from '@langchain/core/runnables';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { InvestigationState } from '../graph/investigation.state';
import { runtimeOf, track } from '../runtime';

// Used when the planner cannot answer (rate limit, outage): the investigation still runs.
export const FALLBACK_PLAN = [
  'Read their alerts',
  'Look at what they did around the alerts',
  'Write the report',
];

/**
 * Step 1: decide what to look at before touching any data. One cheap call that turns the
 * question (and the case it belongs to) into a short plan, which the investigator then
 * follows and the person can read while it works.
 */
export const plannerNode = async (state: InvestigationState, config?: RunnableConfig): Promise<Partial<InvestigationState>> => {
  const rt = runtimeOf(config);

  const steps = await track(rt, 'plan', 'Planning the investigation', async () => {
    const result = await rt.llm.plan([
      new SystemMessage(
        `You plan security investigations for TraceIQ, an audit-log tool.
Given a question, write a short plan (2 to 4 steps) for answering it from the audit log.
The investigator can: read a person's alerts, build a person's timeline, search events by actor/action/time, and search events by meaning.
Each step is a short imperative phrase in plain English. Do not answer the question.`,
      ),
      new HumanMessage(
        [state.context && `CASE:\n${state.context}`, state.history && `EARLIER IN THIS CONVERSATION:\n${state.history}`, `QUESTION: ${state.query}`]
          .filter(Boolean).join('\n\n'),
      ),
    ]);
    const cleaned = (result.steps ?? []).map(x => String(x).trim()).filter(Boolean).slice(0, 4);
    if (cleaned.length === 0) throw new Error('The planner returned no steps');
    return { value: cleaned, detail: `${cleaned.length} steps` };
  }, () => ({ value: FALLBACK_PLAN, detail: 'Planner unavailable, using the standard approach' }));

  rt.emit({ type: 'plan', steps });
  return { plan: steps };
};
