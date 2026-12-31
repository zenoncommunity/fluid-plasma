import { dropletPath, Follower } from "../chart.ts";
import { prefersReducedMotion } from "../motion/motion-env.ts";
import { chartHtml, chartSvg } from "./scale.ts";
import { type FpChartReadPoint, type FpChartTooltip } from "./types.ts";

const CHART_DROP_RADIUS = 4.5;
const CHART_BUBBLE_GAP = 12;
const CHART_BUBBLE_EDGE = 8;

export interface MarkerOverlay {
  setMarker(node: SVGGElement | null): void;
  clear(): void;
  paint(
    dt: number,
    time: number,
    point: FpChartReadPoint | undefined,
    floating: boolean,
    drawnWidth: number,
    height: number,
    tooltipFor: (point: FpChartReadPoint) => FpChartTooltip,
  ): void;
}

export function createMarkerOverlay(plot: HTMLElement, canvas: SVGSVGElement): MarkerOverlay {
  let marker: SVGGElement | null = null;
  let bubble: HTMLElement | null = null;
  let bubbleWidth = 0;
  let bubbleHeight = 0;
  let shown = "";
  const followers: Follower[] = [];
  const bubbleFollower = new Follower();

  const clear = (): void => {
    bubble?.remove();
    bubble = null;
    bubbleWidth = 0;
    bubbleHeight = 0;
    shown = "";
    marker?.replaceChildren();
  };

  return {
    setMarker(node: SVGGElement | null): void {
      marker = node;
    },
    clear,
    paint(dt, time, point, floating, drawnWidth, height, tooltipFor): void {
      if (!point || !marker) {
        clear();
        return;
      }
      const still = prefersReducedMotion();
      const jump = still || (floating ? !shown : !marker.childElementCount);
      const drops = point.drops ?? [];
      while (marker.childElementCount > drops.length * 2) marker.lastElementChild!.remove();
      while (marker.childElementCount < drops.length * 2) {
        chartSvg("path", { class: "ct-halo" }, marker);
        chartSvg("path", { class: "ct-bead" }, marker);
      }
      drops.forEach((drop, i) => {
        const follower = (followers[i] ??= new Follower());
        follower.moveTo(drop.x, drop.y, jump);
        follower.step(dt);
        const { x, y } = follower;
        const halo = marker!.children[i * 2] as SVGPathElement;
        const bead = marker!.children[i * 2 + 1] as SVGPathElement;
        halo.dataset.tone = drop.tone;
        bead.dataset.tone = drop.tone;
        halo.setAttribute(
          "d",
          dropletPath(x.x, y.x, CHART_DROP_RADIUS * 2.2, time * 0.6, i * 2.6 + 2.1),
        );
        bead.setAttribute("d", dropletPath(x.x, y.x, CHART_DROP_RADIUS, time, i * 2.6, x.v, y.v));
      });
      if (!floating) return;
      if (!bubble) {
        bubble = chartHtml("div", "ct-bubble", plot);
        bubble.setAttribute("data-fp-part", "bubble");
        bubble.setAttribute("aria-hidden", "true");
      }
      const tooltip = tooltipFor(point);
      const signature = [tooltip.title, ...tooltip.rows.map((row) => row.text)].join("|");
      if (shown !== signature) {
        bubble.replaceChildren();
        chartHtml("span", "ct-moment", bubble, tooltip.title);
        for (const row of tooltip.rows) {
          const line = chartHtml("span", "ct-value", bubble, row.text);
          if (row.tone) line.dataset.tone = row.tone;
        }
        shown = signature;
        bubbleWidth = bubble.offsetWidth;
        bubbleHeight = bubble.offsetHeight;
      }
      const right = point.x + CHART_BUBBLE_GAP;
      const preferred =
        drawnWidth - right >= bubbleWidth ? right : point.x - CHART_BUBBLE_GAP - bubbleWidth;
      let low = 0;
      let high = drawnWidth - bubbleWidth;
      if (high < 0) {
        const box = canvas.getBoundingClientRect();
        low = CHART_BUBBLE_EDGE - box.left;
        high = document.documentElement.clientWidth - CHART_BUBBLE_EDGE - box.left - bubbleWidth;
      }
      const above = point.y - bubbleHeight - CHART_BUBBLE_GAP;
      const beside = low === 0 && height >= bubbleHeight;
      const top = beside || plot.hasAttribute("data-scroll") ? Math.max(0, above) : above;
      bubbleFollower.moveTo(Math.max(low, Math.min(high, preferred)), top, jump);
      bubbleFollower.step(dt, 100, 20);
      bubble.style.insetInlineStart = `${bubbleFollower.x.x}px`;
      bubble.style.insetBlockStart = `${bubbleFollower.y.x}px`;
    },
  };
}
