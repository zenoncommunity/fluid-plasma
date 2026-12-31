import { compactNumber, formatChartAmount, sumRaw, toChartNumber } from "./format.ts";
import { chartLabel, chartSvg, gridLine, niceStep, roundedBarPath } from "./scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartHead,
  type FpChartTone,
} from "./types.ts";

/**
 * Shared vertical bar-series renderer (rounded and isometric prism bars) for
 * epoch production and hourly account-block charts.
 */

export interface FpBarRow {
  /** Stable identifier for this entry. */
  key: string;
  /** Display text for this entry. */
  label: string;
  /** Heading displayed for this entry. */
  title: string;
  /** Value associated with this entry. */
  value: string | null;
}

export interface FpBarsData {
  rows: FpBarRow[];
  unit: string;
  decimals: number;
}

/** Supported bar shape values. */
export type FpBarShape = "rounded" | "prism";

export interface FpBarsOptions extends FpChartCommonOptions {
  shape: FpBarShape;
  tone: FpChartTone;
  highlightKey: string | null;
  valueLabels: boolean;
  axis: boolean;
  labelEvery: number;
  maxBarSize: number;
  barGap: number;
  radius: number;
  roundBase: boolean;
  height: number;
  period: string;
  bucket?: string;
  formatValue(raw: string, decimals: number): string;
  formatAxis(value: number): string;
}

const BARS_LABEL_ROOM = 44;

export const BARS_DEFAULT_OPTIONS: Omit<FpBarsOptions, "highlightKey"> = {
  loading: false,
  error: "",
  empty: "No data yet",
  interactive: true,
  selectedKey: null,
  shape: "rounded",
  tone: "znn",
  valueLabels: true,
  axis: false,
  labelEvery: 1,
  maxBarSize: 42,
  barGap: 8,
  radius: 5,
  roundBase: true,
  height: 208,
  period: "Total shown",
  formatValue: formatChartAmount,
  formatAxis: compactNumber,
};

export function createBarsChartDefinition(
  name: string,
  defaults: Partial<FpBarsOptions>,
): FpChartDefinition<FpBarsData, FpBarsOptions> {
  return {
    name,
    title: name,
    defaults: { ...BARS_DEFAULT_OPTIONS, highlightKey: null, ...defaults },
    readout: true,
    card: false,
    filters:
      defaults.bucket === undefined
        ? undefined
        : [
            {
              key: "bucket",
              label: "Bar span",
              side: "start",
              choices: (_, options) =>
                options.bucket === undefined
                  ? []
                  : [
                      ["1", "1H"],
                      ["2", "2H"],
                    ],
              value: (options) => options.bucket ?? "",
              patch: (bucket) => ({ bucket }),
            },
          ],
    isEmpty: (data) => data.rows.length === 0,
    draw({ canvas, width, data, options }) {
      const { height } = options;
      const rows = data.rows;
      const values = rows.map((row) =>
        row.value === null ? null : toChartNumber(row.value, data.decimals),
      );
      const peak = Math.max(1, ...values.map((value) => value ?? 0));
      const top = options.axis ? niceStep(peak, 2) * 2 : peak;
      const left = options.axis ? 36 : 0;
      const slot = (width - left) / rows.length;
      const size = Math.max(3, Math.min(options.maxBarSize, slot - options.barGap));
      const depth = options.shape === "prism" ? size / 4 : 0;
      const ceiling = (options.valueLabels ? 40 : 20) + depth;
      const floor = height - 36 - depth;
      const y = (value: number): number => floor - (value / top) * (floor - ceiling);
      if (options.axis) {
        for (const tick of [0, top / 2, top]) {
          gridLine(canvas, left, y(tick), width - left);
          chartLabel(canvas, options.formatAxis(tick), left - 10, y(tick) + 4, "ct-number", "end");
        }
      }
      const every = Math.max(options.labelEvery, Math.ceil(BARS_LABEL_ROOM / slot));
      const overLabels: SVGTextElement[] = [];
      const axisLabels: { node: SVGTextElement; centre: number }[] = [];
      const nodes = rows.map((row, i) => {
        const value = values[i]!;
        const x = left + slot * i + (slot - size) / 2;
        const centre = x + size / 2;
        const group = chartSvg("g", { class: "ct-item" }, canvas);
        group.dataset.tone = options.tone;
        group.toggleAttribute("data-current", row.key === options.highlightKey);
        const at = value === null ? floor : y(value);
        if (value === null) {
          chartSvg("rect", { class: "ct-nodata", x, y: floor - 2, width: size, height: 2 }, group);
        } else if (value === 0) {
          chartSvg("rect", { class: "ct-missed", x, y: floor - 2, width: size, height: 2 }, group);
        } else if (options.shape === "prism") {
          const low = floor + depth;
          const middle = centre;
          const faces: [string, string][] = [
            ["ct-face-left", `${x},${at} ${middle},${at + depth} ${middle},${low} ${x},${floor}`],
            [
              "ct-face-right",
              `${middle},${at + depth} ${x + size},${at} ${x + size},${floor} ${middle},${low}`,
            ],
            [
              "ct-face-top",
              `${x},${at} ${middle},${at - depth} ${x + size},${at} ${middle},${at + depth}`,
            ],
          ];
          for (const [cls, points] of faces) chartSvg("polygon", { class: cls, points }, group);
        } else {
          const d = roundedBarPath(x, at, size, floor, options.radius, options.roundBase);
          chartSvg("path", { class: "ct-bar", d }, group);
        }
        if (options.valueLabels && value !== null) {
          const text = options.formatValue(row.value!, data.decimals);
          const node = chartLabel(group, text, centre, at - depth - 8, "ct-number", "middle");
          node.classList.add("ct-over");
          overLabels.push(node);
        }
        if ((rows.length - 1 - i) % every === 0) {
          const node = chartLabel(canvas, row.label, centre, height - 12, "ct-axis", "middle");
          axisLabels.push({ node, centre });
        }
        return { group, x: centre, y: at - depth };
      });
      const overWidths = overLabels.map((node) => node.getComputedTextLength());
      const axisWidths = axisLabels.map(({ node }) => node.getComputedTextLength());
      for (let i = 0; i < overLabels.length; i++) {
        if (overWidths[i]! > slot - 2) overLabels[i]!.remove();
      }
      for (let i = 0; i < axisLabels.length; i++) {
        const { node, centre } = axisLabels[i]!;
        const half = axisWidths[i]! / 2;
        if (centre + half > width) node.setAttribute("x", String(width - half));
        if (centre - half < left) node.setAttribute("x", String(left + half));
      }
      const reading = (i: number): string =>
        rows[i]!.value === null
          ? "No data"
          : `${options.formatValue(rows[i]!.value!, data.decimals)} ${data.unit}`;
      const current = rows.findIndex((row) => row.key === options.highlightKey);
      const present = rows.flatMap((row, i) => (row.value === null ? [] : [{ row, i }]));
      const best = present.reduce((a, b) => (values[b.i]! > values[a.i]! ? b : a), present[0]);
      const show = (raw: string): string => options.formatValue(raw, data.decimals);
      const raws = present.map(({ row }) => row.value!);
      const ordered = [...raws].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
      const stats: [string, string][] = ordered.length
        ? [
            ["Highest", show(ordered[ordered.length - 1]!)],
            ["Lowest", show(ordered[0]!)],
            ["Average", show(String(BigInt(sumRaw(raws)) / BigInt(raws.length)))],
          ]
        : [];
      const figure = (text: string): FpChartHead["figures"] => [
        { text, unit: data.unit, tone: options.tone },
      ];
      let prevActive = -1;
      return {
        height,
        head: {
          rest: {
            figures: raws.length ? figure(show(sumRaw(raws))) : [{ text: "No data" }],
            moment: options.period,
          },
          at: (i) => ({
            figures:
              rows[i]!.value === null ? [{ text: "No data" }] : figure(show(rows[i]!.value!)),
            moment: rows[i]!.title,
          }),
        },
        guide: { kind: "column", top: 0, bottom: height, width: slot },
        stats,
        summary: best
          ? `${rows.length} bars. The highest is ${best.row.title} with ${reading(best.i)}.`
          : `${rows.length} bars with no data.`,
        scene: {
          rest: current >= 0 ? current : rows.length - 1,
          points: rows.map((row, i) => ({
            key: row.key,
            x: nodes[i]!.x,
            y: nodes[i]!.y,
            title: row.title,
            rows: [{ text: reading(i), tone: options.tone }],
          })),
          find: (px) => Math.max(0, Math.min(rows.length - 1, Math.floor((px - left) / slot))),
          mark: (index) => {
            if (prevActive === index) return;
            if (prevActive >= 0) nodes[prevActive]?.group.removeAttribute("data-active");
            if (index >= 0) nodes[index]?.group.setAttribute("data-active", "");
            prevActive = index;
          },
        },
      };
    },
  };
}
