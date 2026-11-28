/** Theme bridge between the Cordis client context and the slot component. */
export type Theme = 'light' | 'dark';

let theme: Theme = 'light';
const listeners = new Set<(theme: Theme) => void>();

export function getHostTheme(): Theme {
  return theme;
}

export function setHostTheme(next: Theme) {
  if (next === theme) return;
  theme = next;
  for (const listener of [...listeners]) listener(theme);
}

export function subscribeHostTheme(listener: (theme: Theme) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
