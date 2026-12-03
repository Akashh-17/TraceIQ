// Which roles can do what — a copy of the backend's role map (traceIQ-backend/src/types/rbac.types.ts),
// used only to hide controls a person can't use. The server still checks every request.

const AI_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'AUDITOR'];
const EXPORT_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'AUDITOR'];
const EVENT_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'AUDITOR', 'ANALYST'];
const ADMIN_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN'];
const TRIAGE_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'ANALYST']; // MANAGE_DETECTIONS

export const canRunAi = (role?: string) => !!role && AI_ROLES.includes(role);
export const canViewEvents = (role?: string) => !!role && EVENT_ROLES.includes(role);
export const canExportEvents = (role?: string) => !!role && EXPORT_ROLES.includes(role);
export const isAdmin = (role?: string) => !!role && ADMIN_ROLES.includes(role);
export const canManageDetections = (role?: string) => !!role && TRIAGE_ROLES.includes(role);
// MANAGE_RULES: create, edit, switch off, delete and backtest detection rules (admins only).
export const canManageRules = (role?: string) => !!role && ADMIN_ROLES.includes(role);

// "TENANT_ADMIN" → "Admin", for display.
export function roleLabel(role?: string): string {
  switch (role) {
    case 'SUPER_ADMIN': return 'Super admin';
    case 'TENANT_ADMIN': return 'Admin';
    case 'AUDITOR': return 'Auditor';
    case 'ANALYST': return 'Analyst';
    case 'VIEWER': return 'Viewer';
    default: return '';
  }
}
