import type { RunnableConfig } from '@langchain/core/runnables';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { AIMessage, ToolMessage } from '@langchain/core/messages';
import type { InvestigationState } from '../graph/investigation.state';
import { runtimeOf, track } from '../runtime';
import { describeToolCall, summarizeToolResult } from '../tool.labels';

/**
 * Runs the tools the investigator asked for (all of one turn's calls at once). Each call is a
 * visible step with its result summarised. A tool that fails does not end the investigation:
 * the model is told it failed and carries on with what it has.
 */
export function createToolsNode(tools: StructuredToolInterface[]) {
  const byName = new Map(tools.map(t => [t.name, t]));

  return async function toolsNode(state: InvestigationState, config?: RunnableConfig): Promise<Partial<InvestigationState>> {
    const rt = runtimeOf(config);
    const last = state.messages[state.messages.length - 1];
    const calls = last instanceof AIMessage ? (last.tool_calls ?? []) : [];

    const results = await Promise.all(calls.map(call =>
      track<ToolMessage>(rt, 'tool', describeToolCall(call.name, call.args), async () => {
        const tool = byName.get(call.name);
        if (!tool) {
          return { value: new ToolMessage({ content: `Unknown tool: ${call.name}`, tool_call_id: call.id ?? call.name, name: call.name }), detail: 'Unknown tool', failed: true };
        }
        const raw = await tool.invoke(call.args);
        const content = typeof raw === 'string' ? raw : JSON.stringify(raw);
        return {
          value: new ToolMessage({ content, tool_call_id: call.id ?? call.name, name: call.name }),
          detail: summarizeToolResult(call.name, content),
        };
      }, err => ({
        value: new ToolMessage({ content: `Tool failed: ${(err as Error).message}`, tool_call_id: call.id ?? call.name, name: call.name }),
        detail: 'Failed',
      })),
    ));

    return { messages: results };
  };
}
