import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Logo } from '../shared/Logo';
import { ThemeToggle } from '../shared/ThemeToggle';
import { container } from './ui';
import { cn } from '@/lib/utils';

const LINKS = [
  { href: '#how', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#developers', label: 'Developers' },
  { href: '#faq', label: 'FAQ' },
];

// Logo on the left, the section links in a floating pill in the middle, sign-in on the right.
// Transparent over the hero; once you scroll the bar gains a soft background.
export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-[background-color] duration-300',
        scrolled ? 'bg-base/70 backdrop-blur-xl' : 'bg-transparent',
      )}
    >
      {/* Three columns, so the pill sits in the true centre whatever the logo and buttons measure */}
      <nav className={cn(container, 'grid h-20 grid-cols-[1fr_auto_1fr] items-center gap-4')} aria-label="Main">
        <div className="justify-self-start"><Logo /></div>

        <div className="hidden items-center rounded-full border border-border bg-surface/70 p-1.5 shadow-[var(--shadow-card)] backdrop-blur-xl md:flex">
          {LINKS.map(link => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-5 py-2 text-[15px] text-secondary transition-colors hover:bg-hover hover:text-primary hover:no-underline lg:px-6 2xl:text-[16px]"
            >
              {link.label}
            </a>
          ))}
        </div>

        <div className="col-start-3 flex items-center justify-self-end gap-1.5 sm:gap-2">
          <ThemeToggle />
          <Link to="/login" className="whitespace-nowrap px-2 text-[14px] text-secondary transition-colors hover:text-primary hover:no-underline sm:px-3 sm:text-[15px]">
            Sign in
          </Link>
          <Link
            to="/signup"
            className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary px-4 text-[14px] font-medium sm:text-[15px] text-on-ink transition-opacity hover:no-underline hover:opacity-90 sm:px-5"
          >
            Get started <ArrowRight className="hidden h-4 w-4 sm:block" aria-hidden="true" />
          </Link>
        </div>
      </nav>
    </header>
  );
}
