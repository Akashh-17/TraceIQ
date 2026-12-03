import { BaseMessage } from '@langchain/core/messages';
import { Annotation } from '@langchain/langgraph';
import type { ReportDraft } from '../agent.types';

/**
 * What flows through the agent graph (planner → investigator ⇄ tools → reporter → verifier).
 *
 * - messages: the investigator's conversation (prompt, tool calls, tool results).
 * - tenantId: the tenant this investigation is scoped to.
 * - query: the question being answered.
 * - context: the case this was started from, if any (plain text).
 * - history: what earlier questions in this conversation found (plain text).
 * - plan: the planner's steps.
 * - draft: the reporter's report, before the verifier checks it.
 * - finalReport: the verified report.
 */
export const InvestigationStateAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: (x, y) => x.concat(y),
    default: () => [],
  }),
  tenantId: Annotation<string>(),
  query: Annotation<string>(),
  context: Annotation<string>({ reducer: (_x, y) => y, default: () => '' }),
  history: Annotation<string>({ reducer: (_x, y) => y, default: () => '' }),
  plan: Annotation<string[]>({ reducer: (_x, y) => y, default: () => [] }),
  draft: Annotation<ReportDraft | null>({ reducer: (_x, y) => y, default: () => null }),
  finalReport: Annotation<any>({
    reducer: (_x, y) => y, // The last update replaces the previous one
    default: () => null,
  }),
});

export type InvestigationState = typeof InvestigationStateAnnotation.State;
