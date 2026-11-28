/**
 * 2026-11-27: Client module entry. Registers the full-window overlay and the
 * settings page, and forwards the host theme into the canvas layer.
 */
import * as React from 'react';
import { setHostTheme } from './host';
import { SharkOverlay } from './mount';
import { SettingsPage } from './settings-page';

export const inject = ['slots', 'theme'];

type HostContext = {
  theme: { getTheme(): { active?: { colorScheme?: string } } };
  on(event: string, listener: () => void): () => void;
  effect(callback: () => (() => void) | void, label?: string): void;
  slots: {
    inject(name: string, callback: () => (() => void) | void): void;
    register(
      options: { name: string; id: string; order?: number; label?: string | (() => string) },
      component: React.ComponentType<any>,
    ): () => void;
  };
};

function readTheme(ctx: HostContext) {
  try {
    setHostTheme(ctx.theme.getTheme().active?.colorScheme === 'dark' ? 'dark' : 'light');
  } catch {
    setHostTheme('light');
  }
}

export function apply(ctx: HostContext) {
  readTheme(ctx);
  ctx.effect(() => ctx.on('theme/change', () => readTheme(ctx)), 'ascii-shark: host theme');

  ctx.slots.inject('shell.overlay', () =>
    ctx.slots.register(
      { name: 'shell.overlay', id: 'ascii-shark.ocean', order: -100 },
      SharkOverlay,
    ),
  );
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      { name: 'settings.section', id: 'ascii-shark', order: 80, label: () => 'ASCII海洋' },
      SettingsPage,
    ),
  );
}
