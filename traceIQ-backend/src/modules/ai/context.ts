// Plain-text context the agent is given besides the question: the case it was started from,
// and what earlier questions in the same conversation found. Built here (pure functions)
// so it can be tested without a database or a model.

export interface IncidentForContext {
  number: number;
  actor: string;
  status: string;
  severity: string;
  firstAlertAt: Date;
  lastAlertAt: Date;
  detections: { ruleName: string; ruleDescription: string; severity: string; status: string; triggeredAt: Date }[];
}

export function incidentContext(i: IncidentForContext): string {
  const alerts = i.detections
    .map(d => `- ${d.triggeredAt.toISOString()}  ${d.ruleName} (${d.severity}, ${d.status.toLowerCase()}): ${d.ruleDescription}`)
    .join('\n');
  return [
    `This investigation belongs to incident INC-${String(i.number).padStart(4, '0')} for ${i.actor}.`,
    `Status: ${i.status.toLowerCase()}. Highest severity: ${i.severity.toLowerCase()}.`,
    `Its alerts span ${i.firstAlertAt.toISOString()} to ${i.lastAlertAt.toISOString()} (UTC):`,
    alerts || '- (no alerts)',
  ].join('\n');
}

export interface EarlierRun {
  query: string;
  summary: string;
  findings: string[];
}

// What earlier questions in this conversation found, so a follow-up like "and what did they
// do right after that?" has something to refer to. Only the verified answer is carried over.
export function threadHistory(runs: EarlierRun[]): string {
  if (runs.length === 0) return '';
  return runs
    .map((r, n) => [
      `Earlier question ${n + 1}: ${r.query}`,
      `Answer: ${r.summary}`,
      ...r.findings.map(f => `- ${f}`),
    ].join('\n'))
    .join('\n\n');
}
