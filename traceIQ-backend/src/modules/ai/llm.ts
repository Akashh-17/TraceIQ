import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { z } from 'zod';
import { env } from '../../config/env';
import type { AgentLlm } from './agent.types';

const planSchema = z.object({
  steps: z.array(z.string()).describe('2 to 4 short steps, each under 12 words, in the order they should be done.'),
});

const reportSchema = z.object({
  summary: z.string().describe('Two or three sentences: what happened and how worried to be.'),
  findings: z.array(z.object({
    text: z.string().describe('One specific, checkable statement about what the person did.'),
    evidenceEventIds: z.array(z.string()).describe(
      'The "id" values of the audit events in the EVIDENCE that support this statement. Copy them exactly; never invent one.',
    ),
    absence: z.boolean().describe('true only for a statement that something was NOT found (it then has no events to cite).'),
  })).describe('Key findings. Every finding must cite the events it relies on.'),
  recommendations: z.array(z.string()).describe('Recommended next steps for the security team.'),
});

// Built per call, not at import time: the Gemini client throws if no API key is set,
// and the app must still start without one.
const chat = (temperature: number) =>
  new ChatGoogleGenerativeAI({
    model: env.geminiChatModel,
    temperature,
    apiKey: env.googleApiKey,
    maxRetries: 1, // fail fast on rate limits instead of backing off for minutes
  });

export const geminiLlm: AgentLlm = {
  async plan(messages) {
    return chat(0).withStructuredOutput(planSchema).invoke(messages);
  },
  async investigate(tools, messages) {
    return chat(0).bindTools(tools).invoke(messages);
  },
  async report(messages) {
    const draft = await chat(0.2).withStructuredOutput(reportSchema).invoke(messages);
    return draft;
  },
};
