import type { RunnableConfig } from '@langchain/core/runnables';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import type { InvestigationState } from '../graph/investigation.state';
import { runtimeOf, track } from '../runtime';
import { DATA_RULE } from './investigator.node';

// Kept exported from here: older code and tests import them from the reporter.
export { eventIdsInToolResults, toolCallsMade } from '../evidence';

/**
 * Writes the report from the evidence the investigator gathered. Structured output, with every
 * finding asked to cite the events behind it; the verifier checks those citations next.
 */
export const reporterNode = async (state: InvestigationState, config?: RunnableConfig): Promise<Partial<InvestigationState>> => {
  const rt = runtimeOf(config);
  const { messages, query, context, history } = state;

  // Everything the investigator gathered, as text: its notes and every tool result.
  const evidenceStr = messages
    .filter(m => m._getType() === 'ai' || m._getType() === 'tool')
    .map(m => `[${m._getType().toUpperCase()}]: ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`)
    .join('\n\n');

  const draft = await track(rt, 'report', 'Writing the report', async () => {
    const report = await rt.llm.report([
      new SystemMessage(
        `You are a Compliance Investigation Specialist (Agent 2).
Your job is to read the raw technical evidence gathered by the Investigation Agent and produce a structured executive report.
Do NOT invent events. Only base your findings on the evidence provided.
Every finding must list, in evidenceEventIds, the "id" of each audit event it relies on. A finding with no event behind it will be removed.
If there are earlier answers in this conversation, answer only the NEW question: do not repeat earlier findings unless the new answer needs them.
If the evidence says more events existed than were returned ("moreAvailable"), say the findings cover only the events seen.
${DATA_RULE}`,
      ),
      // Gemini requires at least one user message; the system prompt alone is rejected.
      new HumanMessage(
        [
          context && `CASE:\n${context}`,
          history && `EARLIER IN THIS CONVERSATION:\n${history}`,
          `The user asked: "${query}"`,
          `<evidence>\n${evidenceStr}\n</evidence>`,
        ].filter(Boolean).join('\n\n'),
      ),
    ]);
    return { value: report, detail: `${report.findings?.length ?? 0} findings drafted` };
  });

  return { draft };
};
