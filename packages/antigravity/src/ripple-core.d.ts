declare module '../vendor/obsidian-prism/ripple-core.js' {
  const prism: {
    RIPPLE: {
      cellWidth: number;
      cellHeight: number;
      fontSize: number;
      idleAlphaLight: number;
      idleAlphaDark: number;
      [key: string]: unknown;
    };
    createWaveField(cols: number, rows: number): {
      disturb(col: number, row: number): void;
      advance(dt: number): void;
    };
    createGlyphField(
      canvas: HTMLCanvasElement,
      cols: number,
      rows: number,
      waves: unknown,
    ): {
      mode: string;
      setCalmZones(zones: Array<{ x: number; y: number; w: number; h: number; alpha: number }>): void;
      invalidate(): void;
      draw(time: number, palette: Record<string, unknown>, force: boolean): void;
      busy(): boolean;
      dispose(): void;
    };
  };
  export default prism;
}
