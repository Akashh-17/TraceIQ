// Light / dark theme.
//
// The theme is a data-theme attribute on <html>; every colour in index.css is a variable
// that changes with it. index.html applies the saved theme before the page paints (so
// there's never a flash of the wrong colours); this file switches it afterwards.

import { useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'light';

const STORAGE_KEY = 'traceiq-theme';
const listeners = new Set<() => void>();

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function setTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'light') root.dataset.theme = 'light';
  else delete root.dataset.theme; // dark is the default
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode / blocked storage: the theme still switches, it just isn't remembered.
  }
  listeners.forEach(notify => notify());
}

export function toggleTheme(): void {
  setTheme(getTheme() === 'light' ? 'dark' : 'light');
}

// Re-renders the component whenever the theme changes.
export function useTheme(): Theme {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getTheme,
  );
}
