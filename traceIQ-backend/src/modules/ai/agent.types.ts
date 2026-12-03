import type { AIMessage, BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';

// One statement in a report, with the audit events that back it up.
// `absence` marks a finding of the form "nothing like X was found", which has no event to cite.
export interface Claim {
  text: string;
  evidenceEventIds: string[];
  absence?: boolean;
}

// What the reporter writes, before it is checked.
export interface ReportDraft {
  summary: string;
  findings: Claim[];
  recommendations: string[];
}

// What the verifier did to a draft: how many claims it checked and what it threw out.
export interface Verification {
  checked: number;
  kept: number;
  dropped: { text: string; reason: string }[];
  citationsRemoved: number; // cited IDs that were not real events the tools returned
  eventsAvailable: number;  // how many distinct events the tools returned in this run
}

// One thing the agent did, for the reviewable trace.
export type StepKind = 'plan' | 'tool' | 'report' | 'verify';
export interface Step {
  id: string;
  kind: StepKind;
  label: string;
  status: 'ok' | 'error';
  detail?: string;
  ms: number;
}

// What streams to the browser while an investigation runs.
export type AgentEvent =
  | { type: 'run'; id: string; threadId: string }
  | { type: 'plan'; steps: string[] }
  | { type: 'step_start'; id: string; kind: StepKind; label: string }
  | { type: 'step_end'; step: Step }
  | { type: 'done'; run: unknown }
  | { type: 'error'; message: string };

export type Emit = (event: AgentEvent) => void;

// The model calls the agent needs. Kept behind an interface so the whole agent can be
// tested (and run offline) with a scripted fake, and so the provider can be swapped.
export interface AgentLlm {
  plan(messages: BaseMessage[]): Promise<{ steps: string[] }>;
  investigate(tools: StructuredToolInterface[], messages: BaseMessage[]): Promise<AIMessage>;
  report(messages: BaseMessage[]): Promise<ReportDraft>;
}
