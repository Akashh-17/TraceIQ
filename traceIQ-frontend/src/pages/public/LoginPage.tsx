import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { api } from '../../api/axios';
import { AuthLayout, AuthField, PasswordField, AuthError, authPrimaryBtn } from '../../components/auth/AuthUI';

// The public demo account. The button only appears when both are set at build time
// (in Vercel's environment variables), so the repository itself holds no credentials.
// This account is read-only on purpose: it is public to anyone who visits the page.
const DEMO_EMAIL    = import.meta.env.VITE_DEMO_EMAIL as string | undefined;
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD as string | undefined;

export function LoginPage() {
  const navigate = useNavigate();
  const qc       = useQueryClient();
  const setAuth  = useAuthStore(state => state.setAuth);

  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);

  const signIn = async (loginEmail: string, loginPassword: string) => {
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/api/v1/auth/login', { email: loginEmail, password: loginPassword });
      // A previous session may have expired without a logout; never show its cached data.
      qc.clear();
      setAuth(data.data.accessToken, data.data.user);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not sign in. Check your email and password.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void signIn(email, password);
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your TraceIQ workspace"
      footer={<>New to TraceIQ? <Link to="/signup" className="font-medium text-accent">Create a workspace</Link></>}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && <AuthError>{error}</AuthError>}

        <AuthField label="Email" type="email" placeholder="you@company.com" autoComplete="email"
          value={email} onChange={e => setEmail(e.target.value)} required />
        <PasswordField label="Password" placeholder="Your password" autoComplete="current-password"
          value={password} onChange={e => setPassword(e.target.value)} required />

        <button type="submit" disabled={loading} className={`${authPrimaryBtn} mt-2`}>
          {loading ? 'Signing in…' : <>Sign in <ArrowRight className="w-4 h-4" aria-hidden="true" /></>}
        </button>
      </form>

      {DEMO_EMAIL && DEMO_PASSWORD && (
        <div className="mt-5 border-t border-border pt-5 text-center">
          <button type="button" disabled={loading} onClick={() => void signIn(DEMO_EMAIL, DEMO_PASSWORD)}
            className="w-full rounded-lg border border-border px-4 py-2.5 text-[14px] font-medium text-primary transition-colors hover:bg-surface disabled:opacity-60">
            Use the demo account
          </button>
          <p className="mt-2 text-[12px] text-muted">
            Read-only workspace with sample data. No sign-up needed.
          </p>
        </div>
      )}
    </AuthLayout>
  );
}
