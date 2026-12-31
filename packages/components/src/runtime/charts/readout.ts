import { formatAmount } from "../amount.ts";
import { createDigitRoll } from "../motion/digit-roll.ts";
import { chartHtml } from "./scale.ts";
import {
  type FpChartDrawing,
  type FpChartFigure,
  type FpChartHead,
  type FpChartReadPoint,
  type FpChartScene,
  type FpChartTooltip,
} from "./types.ts";

const CHART_ROLL_SUFFIX: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };

function rollNumericSize(text: string): number {
  const match = /-?[\d,]*\.?\d+([KMBT])?/.exec(text);
  return match
    ? Number.parseFloat(match[0].replaceAll(",", "")) * (CHART_ROLL_SUFFIX[match[1] ?? ""] ?? 1)
    : 0;
}

export interface RollingTextControl {
  (text: string): void;
  stop(): void;
}

export function createRollingText(parent: Element): RollingTextControl {
  const box = chartHtml("span", "ct-roll", parent);
  const source = chartHtml("span", "ct-digits", box);
  const roll = createDigitRoll();
  const update = ((text: string) => {
    const before = source.textContent ?? "";
    if (before === text) return;
    source.textContent = text;
    roll.update(source, before, text, rollNumericSize(text) < rollNumericSize(before) ? -9 : 9);
  }) as RollingTextControl;
  update.stop = () => roll.stop();
  return update;
}

interface FigureReserve {
  value: number;
  change: number;
}

const isDefaultFigureText = (figure: FpChartFigure): boolean =>
  !!figure.amount?.token && figure.text === formatAmount(figure.amount.raw, figure.amount.decimals);

function createFigureView(parent: Element) {
  const amount = chartHtml("div", "ct-amount", parent);
  const line = chartHtml("span", "ct-big", amount);
  const value = createRollingText(line);
  const plain = line.firstElementChild as HTMLElement;
  let token: HTMLElement | null = null;
  const unit = chartHtml("span", "ct-unit", line);
  const delta = chartHtml("span", "ct-delta", amount);
  const change = createRollingText(delta);
  let lastRest: string | null = null;
  let unitWidth = 0;
  let lastLineMin = "";
  let lastDeltaMin = "";
  return {
    amount,
    stop(): void {
      value.stop();
      change.stop();
    },
    show(figure: FpChartFigure, reserve: FigureReserve | undefined): void {
      const whole = isDefaultFigureText(figure) ? figure.amount : undefined;
      const rest = whole
        ? (figure.unit ?? "")
        : [figure.amount?.symbol, figure.unit].filter(Boolean).join(" ");
      plain.hidden = !!whole;
      if (token) token.hidden = !whole;
      if (whole) {
        const fresh = !token;
        token ??= document.createElement("fp-amount");
        if (token.getAttribute("decimals") !== String(whole.decimals)) {
          token.setAttribute("decimals", String(whole.decimals));
        }
        if (token.getAttribute("symbol") !== whole.symbol) {
          token.setAttribute("symbol", whole.symbol);
        }
        if (token.getAttribute("token") !== whole.token) token.setAttribute("token", whole.token);
        if (token.getAttribute("value") !== whole.raw) token.setAttribute("value", whole.raw);
        if (fresh) {
          token.setAttribute("roll", "");
          line.insertBefore(token, unit);
        }
      } else value(figure.text);
      if (rest !== lastRest) {
        lastRest = rest;
        unit.textContent = rest;
        unit.hidden = !rest;
        unitWidth = rest ? unit.offsetWidth : 0;
      }
      for (const node of token ? [token, unit] : [unit]) {
        if (figure.tone) node.dataset.tone = figure.tone;
        else delete node.dataset.tone;
      }
      delta.hidden = !figure.change && !reserve?.change;
      delta.style.visibility = figure.change ? "" : "hidden";
      if (figure.change) {
        delta.dataset.direction = figure.change.direction;
        change(figure.change.text);
      } else delete delta.dataset.direction;
      if (!reserve) return;
      const ticker = whole ? whole.symbol.length + 1 : 0;
      const tail = rest ? `${unitWidth}px + 0.5rem` : "0px";
      const nextLineMin = `calc(${reserve.value + ticker}ch + ${tail})`;
      if (nextLineMin !== lastLineMin) {
        lastLineMin = nextLineMin;
        line.style.minInlineSize = nextLineMin;
      }
      const nextDeltaMin = reserve.change ? `calc(${reserve.change}ch + 0.875rem)` : "";
      if (nextDeltaMin !== lastDeltaMin) {
        lastDeltaMin = nextDeltaMin;
        delta.style.minInlineSize = nextDeltaMin;
      }
    },
  };
}

export interface ReadoutController {
  setSkeleton(): void;
  prepare(
    spec: FpChartDrawing["head"],
    scene: FpChartScene | null,
    floating: boolean,
    hasCustomTooltip: boolean,
    tooltipFor: (point: FpChartReadPoint) => FpChartTooltip,
  ): void;
  render(
    at: number,
    scene: FpChartScene | null,
    floating: boolean,
    hasCustomTooltip: boolean,
    tooltipFor: (point: FpChartReadPoint) => FpChartTooltip,
  ): void;
  stop(): void;
}

export function createReadoutController(readout: HTMLElement | null): ReadoutController {
  let headSpec: FpChartDrawing["head"];
  let headShown = "";
  let lastHeadAt = -2;
  let amounts: HTMLElement | null = null;
  let context: HTMLElement | null = null;
  let views: ReturnType<typeof createFigureView>[] = [];
  let reserved: FigureReserve[] = [];
  let longest: FpChartHead | undefined;

  const headFor = (
    at: number,
    scene: FpChartScene | null,
    floating: boolean,
    hasCustomTooltip: boolean,
    tooltipFor: (point: FpChartReadPoint) => FpChartTooltip,
  ): FpChartHead | undefined => {
    const point = scene?.points[at];
    if (!point || floating) return headSpec?.rest;
    const read = hasCustomTooltip ? undefined : headSpec?.at?.(at);
    if (read) return read;
    const tooltip = tooltipFor(point);
    return { figures: tooltip.rows, moment: tooltip.title };
  };

  const writeContext = (head: FpChartHead): void => {
    if (!context) return;
    context.replaceChildren();
    if (head.detail?.length) {
      const details = chartHtml("span", "ct-details", context);
      for (const row of head.detail) {
        const item = chartHtml("span", "ct-detail", details, row.text);
        if (row.tone) item.dataset.tone = row.tone;
      }
    }
    chartHtml("span", "ct-moment", context, head.moment);
  };

  return {
    setSkeleton(): void {
      headSpec = undefined;
      headShown = "";
      lastHeadAt = -2;
      if (!readout) return;
      for (const view of views) view.stop();
      views = [];
      amounts = null;
      context = null;
      readout.replaceChildren();
      chartHtml("span", "ct-bone ct-bone-big", readout);
      chartHtml("span", "ct-bone", readout);
    },
    prepare(spec, scene, floating, hasCustomTooltip, tooltipFor): void {
      headSpec = spec;
      headShown = "";
      lastHeadAt = -2;
      reserved = [];
      longest = undefined;
      if (!readout || !headSpec || floating || !scene) return;
      let length = 0;
      for (let at = -1; at < scene.points.length; at++) {
        const head = headFor(at, scene, floating, hasCustomTooltip, tooltipFor);
        if (!head) continue;
        const written = [head.moment, ...(head.detail ?? []).map((row) => row.text)].join("  ");
        if (written.length > length) {
          length = written.length;
          longest = head;
        }
        head.figures.forEach((figure, i) => {
          const room = (reserved[i] ??= { value: 0, change: 0 });
          room.value = Math.max(room.value, figure.text.length);
          room.change = Math.max(room.change, figure.change?.text.length ?? 0);
        });
      }
    },
    render(at, scene, floating, hasCustomTooltip, tooltipFor): void {
      if (!readout || !headSpec) return;
      if (at === lastHeadAt && headShown) return;
      lastHeadAt = at;
      const head = headFor(at, scene, floating, hasCustomTooltip, tooltipFor);
      if (!head) return;
      const signature = JSON.stringify(head);
      if (signature === headShown) return;
      headShown = signature;
      if (!amounts?.isConnected) {
        readout.replaceChildren();
        amounts = chartHtml("div", "ct-amounts", readout);
        context = chartHtml("p", "ct-context", readout);
        for (const view of views) view.stop();
        views = [];
      }
      while (views.length > head.figures.length) {
        const removed = views.pop()!;
        removed.stop();
        removed.amount.remove();
      }
      while (views.length < head.figures.length) views.push(createFigureView(amounts));
      head.figures.forEach((figure, i) => views[i]!.show(figure, reserved[i]));
      if (longest && context) {
        context.style.minBlockSize = "";
        writeContext(longest);
        context.style.minBlockSize = `${context.offsetHeight}px`;
        longest = undefined;
      }
      writeContext(head);
    },
    stop(): void {
      for (const view of views) view.stop();
      views = [];
    },
  };
}
