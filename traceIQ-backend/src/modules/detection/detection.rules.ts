import { DetectionRule } from './detection.types';
import { DEFAULT_RULES } from './rule.library';
import { compileRule } from './rule.evaluator';

// The rules every workspace starts with, ready to run. They are the SAME data that gets
// stored per workspace (see rule.library.ts and rule.catalog.ts); this list exists for code
// and tests that want the defaults without a database.
//
// Rules only decide whether an event looks suspicious. The cooldown that stops one attack
// from raising dozens of alerts is applied by the engine, after the alert is saved, so a
// failed save can never silence the rule.
export const detectionRules: DetectionRule[] = DEFAULT_RULES.map(rule =>
  compileRule({ ...rule, enabled: true }),
);

export { largestWindowContaining } from './rule.evaluator';
