/** Semantic palette key for chart marks and labels. */
export type FpChartTone = "znn" | "qsr" | "neutral" | "loss" | "alt1" | "alt2";

export type FpChartState = "ready" | "loading" | "empty" | "error";

/** One line of text in a chart readout. */
export interface FpChartReadRow {
  /** Text shown to the reader. */
  text: string;
  /** Color token used to distinguish this entry. */
  tone?: FpChartTone;
}

export interface FpChartDrop {
  x: number;
  y: number;
  tone: FpChartTone;
}

/** Heading and detail rows for a chart data point. */
export interface FpChartTooltip {
  /** Heading displayed for this entry. */
  title: string;
  /** Lines of information shown beneath the tooltip title. */
  rows: FpChartReadRow[];
}

export interface FpChartReadPoint extends FpChartTooltip {
  key: string;
  x: number;
  y: number;
  drops?: FpChartDrop[];
}

export interface FpChartScene {
  points: FpChartReadPoint[];
  find(x: number, y: number): number;
  rest?: number;
  step?(from: number, key: string): number | undefined;
  mark?(index: number): void;
  choose?(index: number): boolean;
  back?(): boolean;
}

export interface FpChartLegendItem {
  key: string;
  label: string;
  tone: FpChartTone;
  hidden?: boolean;
}

export interface FpChartTokenValue {
  raw: string;
  decimals: number;
  symbol: string;
  token: string;
}

export interface FpChartFigure {
  text: string;
  amount?: FpChartTokenValue;
  unit?: string;
  tone?: FpChartTone;
  change?: { direction: "up" | "down" | "flat"; text: string };
}

export interface FpChartHead {
  figures: FpChartFigure[];
  moment: string;
  detail?: FpChartReadRow[];
}

export interface FpChartGuide {
  kind: "line" | "column";
  top: number;
  bottom: number;
  width?: number;
}

export interface FpChartFilter<D, O> {
  key: string;
  label: string;
  side: "start" | "end";
  choices(data: D, options: O): [value: string, text: string][];
  value(options: O, data: D): string;
  patch(value: string): Partial<O>;
  inPlot?(options: O): "start" | "end" | null;
}

export interface FpChartBlob {
  node: SVGPathElement;
  halo: SVGPathElement;
  x: number;
  y: number;
  radius: number;
  seed: number;
}

export interface FpChartDrawing {
  inset?: { start: number; end: number };
  blobs?: FpChartBlob[];
  animate?(time: number, still: boolean): boolean;
  footer?: HTMLElement;
  head?: { rest: FpChartHead; at?(index: number): FpChartHead };
  guide?: FpChartGuide;
  stats?: [label: string, value: string][];
  height: number;
  width?: number;
  scene: FpChartScene;
  summary: string;
  legend?: FpChartLegendItem[];
  note?: string;
}

export interface FpChartZoomConfig<D, O> {
  total(data: D): number;
  picked(options: O): number;
}

export interface FpChartZoomView {
  days: number;
  total: number;
  zoomed: boolean;
}

export interface FpChartCommonOptions {
  label?: string;
  loading: boolean;
  error: string;
  empty: string;
  interactive: boolean;
  selectedKey: string | null;
  zoom?: number | null;
  tooltip?(key: string, tooltip: FpChartTooltip): FpChartTooltip;
}

export interface FpChartDrawContext<D, O> {
  canvas: SVGSVGElement;
  width: number;
  id: string;
  data: D;
  options: O;
  change(next: Partial<O>): void;
  emit(type: string, key: string | null): void;
}

export interface FpChartToolbar<D, O> {
  element: HTMLElement;
  sync(options: O, data: D): void;
}

export interface FpChartDefinition<D, O extends FpChartCommonOptions> {
  name: string;
  title?: string;
  defaults: O;
  isEmpty(data: D): boolean;
  draw(context: FpChartDrawContext<D, O>): FpChartDrawing;
  size?(options: O): string;
  toolbar?(change: (next: Partial<O>) => void): FpChartToolbar<D, O>;
  filters?: FpChartFilter<D, O>[];
  zoom?: FpChartZoomConfig<D, O>;
  readout?: boolean;
  card?: boolean;
  legendPopover?: boolean;
  toggle?(key: string, options: O, data: D): Partial<O>;
  footer?(options: O): HTMLElement | null;
}

export interface FpChartHandle<D, O> {
  update(next: { data?: D; options?: Partial<O> }): void;
  hover(key: string | null): void;
  readonly activeKey: string | null;
  readonly options: O;
  readonly animating: boolean;
  dispose(): void;
}
