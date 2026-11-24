import { useState, type ReactNode, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Logo } from '../shared/Logo';
import { ThemeToggle } from '../shared/ThemeToggle';
import { button, card, field, fieldLabel } from '../ui/styles';
import { cn } from '@/lib/utils';

// The main button on the sign-in and sign-up screens: the app's primary button, full width and taller.
export const authPrimaryBtn = cn(button.primary, 'h-11 w-full text-[15px]');

const authField = cn(field, 'h-11 text-[14px]');

/** Centered auth screen: logo, heading, a card for the form, and an optional footer line. */
export function AuthLayout({ title, subtitle, children, footer }: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-base px-5 py-12 text-primary">
      <div className="aurora opacity-25" aria-hidden="true" />
      <div className="absolute right-4 top-4"><ThemeToggle /></div>

      <div className="relative w-full max-w-[400px] reveal-up">
        <div className="flex justify-center">
          <Logo />
        </div>
        <h1 className="mt-8 text-center text-[26px] font-semibold tracking-[-0.02em]">{title}</h1>
        <p className="mt-2 text-center text-[14.5px] text-secondary">{subtitle}</p>

        <div className={cn(card, 'mt-8 p-6 shadow-[var(--shadow-card)]')}>
          {children}
        </div>

        {footer && <p className="mt-6 text-center text-[14px] text-secondary">{footer}</p>}
      </div>
    </div>
  );
}

/** Label + input pair used by every auth form. */
export function AuthField({ label, hint, ...props }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col">
      <span className={fieldLabel}>{label}</span>
      <input {...props} className={authField} />
      {hint && <span className="mt-1.5 text-[12.5px] text-muted">{hint}</span>}
    </label>
  );
}

/** Password input with a show/hide toggle. */
export function PasswordField({ label, hint, ...props }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="flex flex-col">
      <span className={fieldLabel}>{label}</span>
      <span className="relative">
        <input {...props} type={visible ? 'text' : 'password'} className={cn(authField, 'pr-11')} />
        <button
          type="button"
          onClick={() => setVisible(v => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted transition-colors hover:text-primary"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </span>
      {hint && <span className="mt-1.5 text-[12.5px] text-muted">{hint}</span>}
    </label>
  );
}

/** Error message shown above a form. */
export function AuthError({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-lg bg-sev-high/10 px-3.5 py-2.5 text-[13.5px] text-sev-high">
      {children}
    </div>
  );
}
