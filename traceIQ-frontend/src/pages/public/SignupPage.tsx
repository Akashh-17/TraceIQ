import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, KeyRound } from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { api } from '../../api/axios';
import { CopyButton } from '../../components/shared/CopyButton';
import { AuthLayout, AuthField, PasswordField, AuthError, authPrimaryBtn } from '../../components/auth/AuthUI';

export function SignupPage() {
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail]             = useState('');
  const [password, setPassword]       = useState('');
  const [error, setError]             = useState('');
  const [loading, setLoading]         = useState(false);
  const [apiKey, setApiKey]           = useState<string | null>(null);
  const navigate = useNavigate();
  const qc       = useQueryClient();
  const setAuth  = useAuthStore(state => state.setAuth);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      // The browser's time zone becomes the workspace's, so "business hours" alerts fit the company.
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const { data } = await api.post('/api/v1/auth/signup', { companyName, email, password, timeZone });
      qc.clear();
      setAuth(data.data.accessToken, data.data.user);
      setApiKey(data.data.tenant.apiKey);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not create the workspace. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  /* ── After signup: show the API key once ────────────────────────────── */
  if (apiKey) {
    return (
      <AuthLayout title="Your workspace is ready" subtitle="Save this API key now. It won't be shown again.">
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </span>
            <p className="text-[14px] leading-snug text-secondary">
              Your services use this key to send events to <span className="font-medium text-primary">{companyName}</span>.
            </p>
          </div>

          <div>
            <p className="mb-1.5 text-[13px] font-medium text-secondary">API key</p>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-input py-2.5 pl-3.5 pr-2">
              <code className="flex-1 min-w-0 break-all font-mono text-[13px] text-primary select-all">{apiKey}</code>
              <CopyButton text={apiKey} />
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
              Send it as <code className="font-mono text-secondary">Authorization: Bearer &lt;key&gt;</code>.
              A lost key can't be recovered, only replaced on the Connect data page.
            </p>
          </div>

          <button onClick={() => navigate('/dashboard')} className={authPrimaryBtn}>
            Go to dashboard <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </AuthLayout>
    );
  }

  /* ── Signup form ─────────────────────────────────────────────────────── */
  return (
    <AuthLayout
      title="Create your workspace"
      subtitle="One workspace per company. You'll be its admin."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-accent">Sign in</Link></>}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && <AuthError>{error}</AuthError>}

        <AuthField label="Company name" placeholder="Your company" autoComplete="organization"
          value={companyName} onChange={e => setCompanyName(e.target.value)} required minLength={2} />
        <AuthField label="Work email" type="email" placeholder="you@company.com" autoComplete="email"
          value={email} onChange={e => setEmail(e.target.value)} required />
        <PasswordField label="Password" hint="At least 8 characters" autoComplete="new-password"
          value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />

        <button type="submit" disabled={loading} className={`${authPrimaryBtn} mt-2`}>
          {loading ? 'Creating workspace…' : <>Create workspace <ArrowRight className="w-4 h-4" aria-hidden="true" /></>}
        </button>
      </form>
    </AuthLayout>
  );
}
