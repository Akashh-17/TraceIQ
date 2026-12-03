import { useCallback, useEffect, useRef, useState } from 'react';
import { investigationsApi, streamInvestigation, type InvestigationRun, type StepKind, type StreamEvent } from '../../api/investigations.api';

export interface LiveStep {
  id: string;
  kind: StepKind;
  label: string;
  status: 'running' | 'ok' | 'error';
  detail?: string;
  ms?: number;
}

// An investigation in progress: the question, the plan once it exists, and each step so far.
export interface LiveRun { query: string; plan: string[]; steps: LiveStep[] }

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * One conversation with the AI investigator: the runs so far (oldest first), the run in progress
 * and its steps, and `ask`, which starts a new run in the same conversation (so a follow-up is
 * told what the earlier answers found). Used by the side panel and the case page alike.
 */
export function useInvestigation(opts: {
  actor: string | null;
  incidentId?: string;
  initialRuns?: InvestigationRun[];
  onFinished?: (run: InvestigationRun) => void;
}) {
  const [runs, setRuns] = useState<InvestigationRun[]>(opts.initialRuns ?? []);
  const [live, setLive] = useState<LiveRun | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The latest values, read when a run finishes (which can be many seconds after it started).
  const latest = useRef(opts);
  latest.current = opts;
  const threadId = useRef<string | undefined>(opts.initialRuns?.[opts.initialRuns.length - 1]?.threadId);
  const abort = useRef<AbortController | null>(null);

  // Leaving (another person picked, panel unmounted) stops listening; the run itself carries on
  // on the server and shows up in the history.
  useEffect(() => () => abort.current?.abort(), []);

  const ask = useCallback(async (question: string) => {
    const query = question.trim();
    if (!query || abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setLive({ query, plan: [], steps: [] });

    let runId: string | undefined;
    let finished: InvestigationRun | undefined;
    let failure: string | undefined;

    const onEvent = (e: StreamEvent) => {
      switch (e.type) {
        case 'run': runId = e.id; threadId.current = e.threadId; break;
        case 'plan': setLive(l => l && { ...l, plan: e.steps }); break;
        case 'step_start':
          setLive(l => l && { ...l, steps: [...l.steps, { id: e.id, kind: e.kind, label: e.label, status: 'running' }] });
          break;
        case 'step_end':
          setLive(l => l && {
            ...l,
            steps: l.steps.map(s => s.id === e.step.id ? { ...s, status: e.step.status, detail: e.step.detail, ms: e.step.ms } : s),
          });
          break;
        case 'done': finished = e.run; break;
        case 'error': failure = e.message; break;
      }
    };

    try {
      await streamInvestigation(
        { query, actor: latest.current.actor, incidentId: latest.current.incidentId, threadId: threadId.current },
        onEvent,
        controller.signal,
      );
      // The connection can drop before the end (a proxy, a sleeping laptop) while the server
      // keeps working. The run is saved either way, so wait for it instead of reporting a failure.
      for (let i = 0; i < 40 && !finished && !failure && runId; i++) {
        await sleep(1500);
        const run = await investigationsApi.get(runId);
        if (run.status === 'COMPLETE') finished = run;
        if (run.status === 'FAILED') failure = run.error ?? 'The investigation could not be completed.';
      }
      if (finished) {
        setRuns(r => [...r, finished!]);
        latest.current.onFinished?.(finished);
      } else {
        setError(failure ?? 'The investigation could not be completed. Try again in a moment.');
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'The investigation could not be completed.');
    } finally {
      abort.current = null;
      setLive(null);
    }
  }, []);

  return { runs, live, error, ask, running: live !== null, dismissError: () => setError(null) };
}
