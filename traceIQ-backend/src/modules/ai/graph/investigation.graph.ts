import { StateGraph, END } from '@langchain/langgraph';
import { AIMessage } from '@langchain/core/messages';
import { InvestigationStateAnnotation, InvestigationState } from './investigation.state';
import { plannerNode } from '../nodes/planner.node';
import { createInvestigatorNode } from '../nodes/investigator.node';
import { createToolsNode } from '../nodes/tools.node';
import { reporterNode } from '../nodes/reporter.node';
import { verifierNode } from '../nodes/verifier.node';
import { createTools } from '../tools/ai.tools';
import type { StructuredToolInterface } from '@langchain/core/tools';

// Each investigator turn is one LLM request. Capping turns keeps a whole investigation
// (planner + turns + reporter) inside free-tier per-minute request limits.
export const MAX_INVESTIGATOR_TURNS = 3;

export function shouldContinue(state: InvestigationState) {
  const { messages } = state;
  const lastMessage = messages[messages.length - 1];
  const investigatorTurns = messages.filter(m => m instanceof AIMessage).length;

  if (
    investigatorTurns < MAX_INVESTIGATOR_TURNS &&
    lastMessage instanceof AIMessage && lastMessage.tool_calls && lastMessage.tool_calls.length > 0
  ) {
    return 'tools';
  }

  return 'reporter';
}

/**
 * Builds the compiled investigation graph scoped to a single tenant:
 *
 *   planner → investigator ⇄ tools → reporter → verifier
 *
 * Tools are created fresh per investigation so the LLM can never cross tenant boundaries.
 * The model and the progress callback come in through the run's `configurable.runtime`.
 */
export function createInvestigationGraph(tenantId: string, tools: StructuredToolInterface[] = createTools(tenantId)) {

  return new StateGraph(InvestigationStateAnnotation)
    .addNode('planner', plannerNode)
    .addNode('investigator', createInvestigatorNode(tools))
    .addNode('tools', createToolsNode(tools))
    .addNode('reporter', reporterNode)
    .addNode('verifier', verifierNode)

    .addEdge('__start__', 'planner')
    .addEdge('planner', 'investigator')

    .addConditionalEdges('investigator', shouldContinue, {
      tools: 'tools',
      reporter: 'reporter',
    })

    .addEdge('tools', 'investigator')
    .addEdge('reporter', 'verifier')
    .addEdge('verifier', END)

    .compile();
}
