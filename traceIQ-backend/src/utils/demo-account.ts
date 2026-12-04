// The public demo account is shared by every visitor of the live demo, so no visitor may
// do anything that would lock the others out (change its password, sign everyone out).
// The account is identified by the DEMO_USER_EMAIL setting; when it is not set, nothing
// is special and every account behaves normally.
export function isDemoAccount(email: string, demoEmail: string | undefined): boolean {
  if (!demoEmail) return false;
  return email.trim().toLowerCase() === demoEmail.trim().toLowerCase();
}
