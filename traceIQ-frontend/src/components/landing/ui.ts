// Shared classes for the landing page.
// Widths and type grow with the screen, so a large monitor is filled instead of
// showing a narrow column with empty margins.

export const container = 'mx-auto w-full max-w-[1720px] px-5 sm:px-8 lg:px-12';

export const primaryButton =
  'inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-medium text-on-ink ' +
  'transition-opacity hover:no-underline hover:opacity-90 2xl:h-12 2xl:px-6 2xl:text-[16px]';

export const secondaryButton =
  'inline-flex h-11 items-center gap-2 rounded-full border border-border px-5 text-[15px] font-medium text-primary ' +
  'transition-colors hover:bg-hover hover:no-underline 2xl:h-12 2xl:px-6 2xl:text-[16px]';

export const sectionTitle =
  'text-[clamp(30px,3.6vw,64px)] font-semibold leading-[1.04] tracking-[-0.035em] text-primary text-balance';

export const lead = 'text-[clamp(17px,1.1vw,20px)] leading-relaxed text-secondary';
