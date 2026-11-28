/**
 * 2026-11-27: React host for the full-window stage. The wrapper is click-through
 * so every pointer event reaches the application; the scene observes presses on
 * window in the capture phase.
 */
import * as React from 'react';
import { OceanScene } from './scene';

declare global {
  interface Window {
    __DSH_ASCII_SHARK__?: {
      snapshot(): unknown;
      perf(reset?: boolean): unknown;
      pressAt(x: number, y: number): void;
      setSettings(patch: Record<string, unknown>): unknown;
      dispose(): void;
    };
  }
}

export function SharkOverlay() {
  const root = React.useRef<HTMLDivElement>(null);
  const ocean = React.useRef<HTMLCanvasElement>(null);
  const ripple = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const rootNode = root.current;
    const oceanNode = ocean.current;
    const rippleNode = ripple.current;
    if (!rootNode || !oceanNode || !rippleNode) return;
    const scene = new OceanScene(rootNode, oceanNode, rippleNode);
    window.__DSH_ASCII_SHARK__ = {
      snapshot: () => scene.snapshot(),
      perf: (reset = false) => scene.perf(reset),
      pressAt: (x, y) => scene.pressAt(x, y),
      setSettings: (patch) => scene.setSettings(patch),
      dispose: () => scene.dispose(),
    };
    return () => {
      delete window.__DSH_ASCII_SHARK__;
      scene.dispose();
    };
  }, []);

  return React.createElement(
    'div',
    {
      ref: root,
      'data-dsh-ascii-shark': '',
      style: {
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 0,
      },
    },
    React.createElement('canvas', {
      ref: ocean,
      'aria-hidden': true,
      style: {
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      },
    }),
    React.createElement('canvas', {
      ref: ripple,
      'aria-hidden': true,
      hidden: true,
      style: {
        position: 'absolute',
        left: 0,
        top: 0,
        pointerEvents: 'none',
      },
    }),
  );
}
