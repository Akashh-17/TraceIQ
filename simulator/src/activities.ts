// What each role does during a working day, and how often (weight).
// A finance analyst mostly approves transactions; an engineer mostly pushes code.
// Normal exports stay well under 1,000 records: only planted incidents go above it.

import type { Role } from './profile.ts';
import type { Random } from './random.ts';

export interface Activity {
  weight: number;
  action: string;
  service: string;
  resourceType: string;
  idPrefix: string; // resource IDs become e.g. "txn_1042"
  metadata?: (random: Random) => Record<string, unknown>;
}

const amountInr = (random: Random, min: number, max: number) => ({
  amount: Math.round(random.float(min, max) / 100) * 100,
  currency: 'INR',
});

export const ACTIVITIES: Record<Role, Activity[]> = {
  ENGINEER: [
    { weight: 25, action: 'CODE_PUSHED', service: 'GIT_SERVICE', resourceType: 'repository', idPrefix: 'repo',
      metadata: r => ({ branch: r.pick(['main', 'develop', 'feature/payments', 'fix/login-timeout']), commits: r.int(1, 6) }) },
    { weight: 10, action: 'PULL_REQUEST_MERGED', service: 'GIT_SERVICE', resourceType: 'pull_request', idPrefix: 'pr' },
    { weight: 15, action: 'LOGS_VIEWED', service: 'OBSERVABILITY_SERVICE', resourceType: 'log_stream', idPrefix: 'logs',
      metadata: r => ({ service: r.pick(['payments-api', 'auth-api', 'ledger-worker']) }) },
    { weight: 8, action: 'DEPLOYMENT_TRIGGERED', service: 'DEPLOY_SERVICE', resourceType: 'deployment', idPrefix: 'deploy',
      metadata: r => ({ environment: r.pick(['staging', 'staging', 'production']) }) },
    { weight: 10, action: 'RECORD_READ', service: 'DATA_PLATFORM', resourceType: 'table', idPrefix: 'tbl',
      metadata: r => ({ rows: r.int(1, 200) }) },
    { weight: 4, action: 'CONFIG_CHANGED', service: 'CONFIG_SERVICE', resourceType: 'config', idPrefix: 'cfg' },
    { weight: 3, action: 'SECRET_ACCESSED', service: 'VAULT_SERVICE', resourceType: 'secret', idPrefix: 'secret' },
  ],

  FINANCE: [
    { weight: 30, action: 'TRANSACTION_APPROVED', service: 'PAYMENTS_SERVICE', resourceType: 'transaction', idPrefix: 'txn',
      metadata: r => amountInr(r, 5_000, 250_000) },
    { weight: 6, action: 'TRANSACTION_REJECTED', service: 'PAYMENTS_SERVICE', resourceType: 'transaction', idPrefix: 'txn',
      metadata: r => ({ ...amountInr(r, 50_000, 2_500_000), reason: r.pick(['limit_exceeded', 'kyc_pending', 'fraud_flag', 'daily_limit']) }) },
    { weight: 20, action: 'RECORD_READ', service: 'PAYMENTS_SERVICE', resourceType: 'transaction', idPrefix: 'txn' },
    { weight: 12, action: 'INVOICE_CREATED', service: 'BILLING_SERVICE', resourceType: 'invoice', idPrefix: 'inv',
      metadata: r => amountInr(r, 10_000, 500_000) },
    { weight: 10, action: 'REPORT_GENERATED', service: 'REPORTING_SERVICE', resourceType: 'report', idPrefix: 'rpt',
      metadata: r => ({ type: r.pick(['daily_settlement', 'weekly_revenue', 'reconciliation']) }) },
    { weight: 5, action: 'DATA_EXPORTED', service: 'REPORTING_SERVICE', resourceType: 'report', idPrefix: 'rpt',
      metadata: r => ({ recordsCount: r.int(20, 600), format: r.pick(['csv', 'xlsx']) }) },
  ],

  SUPPORT: [
    { weight: 35, action: 'CUSTOMER_VIEWED', service: 'CRM_SERVICE', resourceType: 'customer', idPrefix: 'cust' },
    { weight: 30, action: 'TICKET_UPDATED', service: 'SUPPORT_SERVICE', resourceType: 'ticket', idPrefix: 'tkt' },
    { weight: 12, action: 'TICKET_CLOSED', service: 'SUPPORT_SERVICE', resourceType: 'ticket', idPrefix: 'tkt' },
    { weight: 4, action: 'ACCOUNT_UNLOCKED', service: 'AUTH_SERVICE', resourceType: 'customer_account', idPrefix: 'acct' },
    { weight: 3, action: 'REFUND_ISSUED', service: 'PAYMENTS_SERVICE', resourceType: 'refund', idPrefix: 'rfd',
      metadata: r => amountInr(r, 200, 20_000) },
  ],

  COMPLIANCE: [
    { weight: 25, action: 'AUDIT_LOG_VIEWED', service: 'AUDIT_SERVICE', resourceType: 'audit_log', idPrefix: 'log',
      metadata: r => ({ range: r.pick(['today', 'last_7_days', 'last_30_days']) }) },
    { weight: 20, action: 'RECORD_READ', service: 'PAYMENTS_SERVICE', resourceType: 'transaction', idPrefix: 'txn' },
    { weight: 15, action: 'REPORT_GENERATED', service: 'REPORTING_SERVICE', resourceType: 'report', idPrefix: 'rpt',
      metadata: r => ({ type: r.pick(['aml_review', 'kyc_audit', 'compliance_check']) }) },
    { weight: 6, action: 'DATA_EXPORTED', service: 'REPORTING_SERVICE', resourceType: 'report', idPrefix: 'rpt',
      metadata: r => ({ recordsCount: r.int(50, 900), format: 'csv' }) },
    { weight: 3, action: 'POLICY_UPDATED', service: 'POLICY_SERVICE', resourceType: 'policy', idPrefix: 'pol' },
  ],

  IT_ADMIN: [
    { weight: 15, action: 'LOGS_VIEWED', service: 'OBSERVABILITY_SERVICE', resourceType: 'log_stream', idPrefix: 'logs' },
    { weight: 8, action: 'PASSWORD_RESET', service: 'IDENTITY_SERVICE', resourceType: 'user', idPrefix: 'usr' },
    { weight: 8, action: 'CONFIG_CHANGED', service: 'CONFIG_SERVICE', resourceType: 'config', idPrefix: 'cfg' },
    { weight: 6, action: 'PERMISSION_CHANGED', service: 'IDENTITY_SERVICE', resourceType: 'user', idPrefix: 'usr',
      metadata: r => ({ from: r.pick(['VIEWER', 'ANALYST']), to: r.pick(['ANALYST', 'AUDITOR']) }) },
    { weight: 5, action: 'USER_CREATED', service: 'IDENTITY_SERVICE', resourceType: 'user', idPrefix: 'usr' },
    { weight: 5, action: 'DEVICE_ENROLLED', service: 'MDM_SERVICE', resourceType: 'device', idPrefix: 'dev' },
    { weight: 2, action: 'USER_DEACTIVATED', service: 'IDENTITY_SERVICE', resourceType: 'user', idPrefix: 'usr' },
  ],
};

// Roughly how many actions an average person in each role does on a working day.
export const DAILY_ACTIONS: Record<Role, number> = {
  ENGINEER: 28,
  FINANCE: 38,
  SUPPORT: 50,
  COMPLIANCE: 22,
  IT_ADMIN: 26,
};
