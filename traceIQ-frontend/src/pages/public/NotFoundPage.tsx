import { Link } from 'react-router-dom';
import { Logo } from '../../components/shared/Logo';
import { button } from '../../components/ui/styles';
import { useAuthStore } from '../../store/auth.store';

export function NotFoundPage() {
  // Signed in → back to the app; otherwise → the home page. (The user is remembered across
  // reloads; the token isn't, so checking the token would miss a signed-in person here.)
  const signedIn = !!useAuthStore(state => state.user);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-base px-6 text-center">
      <Logo />
      <p className="mt-12 font-mono text-[13px] text-muted">404</p>
      <h1 className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-primary">This page doesn’t exist</h1>
      <p className="mt-2 max-w-sm text-[14.5px] leading-relaxed text-secondary">
        The link may be old, or the address mistyped.
      </p>
      <Link to={signedIn ? '/dashboard' : '/'} className={`${button.primary} mt-8`}>
        {signedIn ? 'Go to overview' : 'Go to the home page'}
      </Link>
    </div>
  );
}
