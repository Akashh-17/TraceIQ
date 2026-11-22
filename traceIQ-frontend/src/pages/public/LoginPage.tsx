import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { api } from '../../api/axios';
import { AuthLayout, AuthField, PasswordField, AuthError, authPrimaryBtn } from '../../components/auth/AuthUI';

export function LoginPage() {
  const navigate = useNavigate();
  const qc       = useQueryClient();
  const setAuth  = useAuthStore(state => state.setAuth);

  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/api/v1/auth/login', { email, password });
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

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your TraceIQ workspace"
      footer={<>New to TraceIQ? <Link to="/signup" className="text-violet-300 hover:text-violet-200">Create a workspace</Link></>}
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
    </AuthLayout>
  );
}
