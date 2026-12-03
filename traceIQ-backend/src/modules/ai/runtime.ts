import { randomUUID } from 'node:crypto';
import type { RunnableConfig } from '@langchain/core/runnables';
import type { AgentLlm, Emit, Step, StepKind } from './agent.types';

// What the graph's nodes need besides the state: the model, and a way to tell the outside
// world what is happening. Passed through LangGraph's `configurable`, so the nodes stay
// plain functions and a test can hand them a scripted model.
export interface AgentRuntime {
  llm: AgentLlm;
  emit: Emit;
}

export function runtimeOf(config?: RunnableConfig): AgentRuntime {
  const rt = config?.configurable?.['runtime'] as AgentRuntime | undefined;
  if (!rt) throw new Error('Agent runtime missing from the graph config');
  return rt;
}

/**
 * Runs one unit of agent work as a visible step: announces it, times it, announces how it
 * ended. `fn` returns the value plus a short human detail ("14 events"). A thrown error is
 * reported as a failed step and re-thrown, unless `fallback` says how to carry on.
 */
export async function track<T>(
  rt: AgentRuntime,
  kind: StepKind,
  label: string,
  fn: () => Promise<{ value: T; detail?: string; failed?: boolean }>,
  fallback?: (err: unknown) => { value: T; detail?: string },
): Promise<T> {
  const id = randomUUID();
  const started = Date.now();
  rt.emit({ type: 'step_start', id, kind, label });
  const end = (status: Step['status'], detail?: string) =>
    rt.emit({ type: 'step_end', step: { id, kind, label, status, ...(detail && { detail }), ms: Date.now() - started } });

  try {
    const r = await fn();
    end(r.failed ? 'error' : 'ok', r.detail);
    return r.value;
  } catch (err) {
    if (fallback) {
      const r = fallback(err);
      end('error', r.detail ?? (err as Error)?.message);
      return r.value;
    }
    end('error', (err as Error)?.message);
    throw err;
  }
}
