import { emit } from "../events.ts";
import { chartHtml } from "./scale.ts";
import { type FpChartFilter, type FpChartLegendItem, type FpChartZoomView } from "./types.ts";

const CHART_ZOOM_STOPS = [7, 14, 30, 60, 90, 180, 365, 730];
const CHART_ZOOM_MIN = CHART_ZOOM_STOPS[0]!;

export function windowDays(zoom: number | null | undefined, picked: number, total: number): number {
  return Math.min(zoom ?? picked, total);
}

export function presetFor<K extends string>(
  presets: [K, number][],
  chosen: K,
  days: number,
  total: number,
): K | "" {
  const fits = presets.filter(([, length]) => Math.min(length, total) === days).map(([key]) => key);
  return fits.includes(chosen) ? chosen : (fits[0] ?? "");
}

const closerDays = (days: number): number =>
  CHART_ZOOM_STOPS.findLast((stop) => stop < days) ?? CHART_ZOOM_MIN;
const widerDays = (days: number, total: number): number =>
  CHART_ZOOM_STOPS.find((stop) => stop > days && stop < total) ?? total;

export function createZoomControl(
  parent: Element,
  apply: (days: number | null) => void,
  signal?: AbortSignal,
): { sync(next: FpChartZoomView | null): void } {
  const element = document.createElement("fp-button-group");
  element.className = "ct-zoom";
  element.setAttribute("label", "Zoom");
  const status = document.createElement("span");
  status.className = "ct-summary";
  status.setAttribute("role", "status");
  let view: FpChartZoomView = { days: 0, total: 0, zoomed: false };

  const button = (icon: string, label: string): HTMLElement => {
    const node = document.createElement("fp-icon-button");
    node.setAttribute("size", "s");
    node.setAttribute("icon", icon);
    node.setAttribute("label", label);
    element.append(node);
    return node;
  };
  const out = button("magnifying-glass-minus", "Zoom out");
  const reset = button("arrows-out", "Reset zoom");
  const closeIn = button("magnifying-glass-plus", "Zoom in");

  const press = (node: HTMLElement, next: () => number | null): void => {
    node.addEventListener(
      "click",
      () => {
        if (node.hasAttribute("disabled")) return;
        apply(next());
        status.textContent =
          view.days >= view.total ? "Showing all days" : `Showing the past ${view.days} days`;
        requestAnimationFrame(() => {
          if (!node.hasAttribute("disabled")) return;
          const active = document.activeElement;
          if (active !== document.body && !node.contains(active)) return;
          [closeIn, out]
            .find((other) => !other.hasAttribute("disabled"))
            ?.querySelector("button")
            ?.focus();
        });
      },
      { signal },
    );
  };
  press(out, () => widerDays(view.days, view.total));
  press(reset, () => null);
  press(closeIn, () => closerDays(view.days));

  parent.append(element, status);

  return {
    sync(next: FpChartZoomView | null): void {
      if (next?.days !== view.days) status.textContent = "";
      view = next ?? view;
      element.hidden = next !== null && next.total <= CHART_ZOOM_MIN;
      out.toggleAttribute("disabled", !next || next.days >= next.total);
      reset.toggleAttribute("disabled", !next || !next.zoomed);
      closeIn.toggleAttribute("disabled", !next || next.days <= CHART_ZOOM_MIN);
    },
  };
}

export function createFilterControls<D, O>(
  host: HTMLElement,
  stage: HTMLElement,
  sides: { start: HTMLElement; end: HTMLElement },
  defs: FpChartFilter<D, O>[],
  getState: () => { data: D; options: O },
  change: (next: Partial<O>) => void,
  signal: AbortSignal,
): { sync(): void }[] {
  return defs.map((filter) => {
    const element = chartHtml("div", `ct-filter ct-${filter.key}`, sides[filter.side]);
    const group = document.createElement("fp-toggle-group");
    group.setAttribute("label", filter.label);
    const select = document.createElement("fp-select");
    select.setAttribute("label", filter.label);
    select.setAttribute("size", "xs");
    select.setAttribute("placeholder", "Custom");
    select.setAttribute("hide-label", "");
    element.append(group, select);
    const pick = (event: Event): void => {
      const { data, options } = getState();
      const value = (event.currentTarget as HTMLElement & { value: string }).value;
      if (!value || value === filter.value(options, data)) return;
      change(filter.patch(value));
      emit(host, "chart-filter", { detail: { key: filter.key, value } });
    };
    group.addEventListener("change", pick, { signal });
    select.addEventListener("change", pick, { signal });
    let signature = "";
    return {
      sync(): void {
        const { data, options } = getState();
        const choices = filter.choices(data, options);
        element.hidden = choices.length < 2;
        const next = JSON.stringify(choices);
        if (next !== signature) {
          signature = next;
          group.replaceChildren();
          select.replaceChildren();
          for (const [value, text] of choices) {
            const button = chartHtml("fp-toggle-button" as "span", "", group, text);
            button.setAttribute("value", value);
            button.setAttribute("size", "s");
            chartHtml("fp-option" as "span", "", select, text).setAttribute("value", value);
          }
        }
        const value = filter.value(options, data);
        group.setAttribute("value", value);
        (select as HTMLElement & { value: string }).value = value;
        const inside = filter.inPlot?.(options) ?? null;
        const home = inside ? stage : sides[filter.side];
        if (element.parentElement !== home) home.prepend(element);
        if (inside) element.dataset.inplot = inside;
        else delete element.dataset.inplot;
      },
    };
  });
}

export function createLegendController(
  dock: HTMLElement,
  endSide: HTMLElement,
  usePopover: boolean,
  interactiveToggle: boolean,
  onToggle: (key: string) => void,
  signal: AbortSignal,
): { draw(items: FpChartLegendItem[]): void } {
  const legend = chartHtml("div", "ct-legend", dock);
  legend.setAttribute("data-fp-part", "legend");
  let legendPop: HTMLElement | null = null;
  let legendTrigger: HTMLElement | null = null;
  let legendPopList: HTMLElement | null = null;

  if (usePopover) {
    legendPop = document.createElement("fp-popover");
    legendPop.className = "ct-legend-pop";
    legendPop.setAttribute("placement", "top-end");
    legendPop.setAttribute("label", "Legend");
    legendPop.hidden = true;
    legendTrigger = document.createElement("fp-icon-button");
    legendTrigger.className = "ct-legend-trigger";
    legendTrigger.setAttribute("slot", "trigger");
    legendTrigger.setAttribute("size", "s");
    legendTrigger.setAttribute("variant", "outline");
    legendTrigger.setAttribute("icon", "funnel");
    legendTrigger.setAttribute("label", "Legend");
    legendPopList = chartHtml("div", "ct-legend ct-legend-list");
    legendPop.append(legendTrigger, legendPopList);
    endSide.append(legendPop);
  }

  const onClick = (event: Event): void => {
    if (!interactiveToggle) return;
    const key = (event.target as Element).closest<HTMLElement>("button[data-key]")?.dataset.key;
    if (key !== undefined) onToggle(key);
  };
  legend.addEventListener("click", onClick, { signal });
  legendPopList?.addEventListener("click", onClick, { signal });

  const fill = (target: HTMLElement, items: FpChartLegendItem[]): void => {
    const signature = items.map((item) => `${item.key}:${item.label}:${item.tone}`).join("|");
    if (target.dataset.signature !== signature) {
      target.dataset.signature = signature;
      target.replaceChildren();
      for (const item of items) {
        const entry = chartHtml(interactiveToggle ? "button" : "span", "ct-key", target);
        entry.dataset.key = item.key;
        if (entry instanceof HTMLButtonElement) entry.type = "button";
        chartHtml("span", "ct-swatch", entry).dataset.tone = item.tone;
        chartHtml("span", "", entry, item.label);
      }
    }
    if (!interactiveToggle) return;
    items.forEach((item, i) =>
      target.children[i]?.setAttribute("aria-pressed", String(!item.hidden)),
    );
  };

  return {
    draw(items: FpChartLegendItem[]): void {
      if (usePopover && legendPop && legendPopList && legendTrigger) {
        const hasItems = items.length > 0;
        legendPop.hidden = !hasItems;
        if (hasItems) {
          fill(legendPopList, items);
          legendTrigger.toggleAttribute(
            "data-filtered",
            items.some((item) => item.hidden),
          );
          legend.replaceChildren();
          delete legend.dataset.signature;
          return;
        }
        legendPopList.replaceChildren();
        delete legendPopList.dataset.signature;
      }
      fill(legend, items);
    },
  };
}

export function renderStatsBlock(
  target: HTMLElement,
  items: [label: string, value: string][],
): void {
  target.replaceChildren();
  for (const [term, value] of items) {
    const item = chartHtml("div", "ct-stat", target);
    chartHtml("dt", "", item, term);
    chartHtml("dd", "", item, value);
  }
}
