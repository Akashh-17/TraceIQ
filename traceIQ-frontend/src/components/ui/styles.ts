// The app's shared styles. Every page uses these, so a button or a text field looks and
// behaves the same everywhere. They're plain class strings, combined with cn() when needed.

const buttonBase =
  'inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-medium ' +
  'transition-colors hover:no-underline disabled:cursor-not-allowed disabled:opacity-40';

export const button = {
  // The one main action on a screen.
  primary: `${buttonBase} bg-primary text-on-ink hover:opacity-90`,
  // Everything else.
  secondary: `${buttonBase} border border-border bg-surface text-primary hover:bg-hover`,
  // Anything that opens the AI investigator.
  ai: `${buttonBase} border border-accent/40 bg-accent/10 text-accent hover:bg-accent/15`,
  // Quiet, for actions inside a row or a card.
  ghost: `${buttonBase} text-secondary hover:bg-hover hover:text-primary`,
  // Can't be undone: removing, replacing.
  danger: `${buttonBase} border border-sev-high/40 text-sev-high hover:bg-sev-high/10`,
};

// A smaller button for use inside table rows and lists.
export const buttonSmall = 'h-8 px-3 text-[13px]';

// Text inputs and selects.
export const field =
  'h-9 w-full rounded-lg border border-border bg-input px-3 text-[13.5px] text-primary placeholder:text-muted ' +
  'transition focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-50';

// The label above a field.
export const fieldLabel = 'mb-1.5 block text-[13px] font-medium text-secondary';

// A raised box that groups related content.
export const card = 'rounded-2xl border border-border bg-surface';

// Data: emails, action codes, ids, keys.
export const mono = 'font-mono text-[13px]';
