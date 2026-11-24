import { useEffect, useRef, type HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const STAGGER_MS = 90;
const MAX_STAGGER = 6;

/**
 * Fades and lifts its content in the first time it scrolls into view.
 * `index` staggers siblings (0, 1, 2...) so a row of cards arrives one after another.
 * With reduced motion turned on, the CSS shows everything immediately (see .reveal).
 */
export function Reveal({ index = 0, className, style, children, ...rest }: HTMLAttributes<HTMLDivElement> & { index?: number }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Very old browsers: just show it.
    if (typeof IntersectionObserver === 'undefined') {
      el.classList.add('is-visible');
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          el.classList.add('is-visible');
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={cn('reveal', className)}
      style={{ ...style, ['--reveal-delay' as string]: `${Math.min(index, MAX_STAGGER) * STAGGER_MS}ms` }}
      {...rest}
    >
      {children}
    </div>
  );
}
