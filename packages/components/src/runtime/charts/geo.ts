import { geoArea, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import atlas from "world-atlas/countries-110m.json" with { type: "json" };
import { dropletPath } from "../chart.ts";
import { CHART_COMMON_DEFAULTS, mountChartEngine } from "./engine.ts";
import { NUMERIC_BY_ALPHA2 } from "./iso.ts";
import { chartHtml, chartSvg } from "./scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartHandle,
  type FpChartReadPoint,
  type FpChartReadRow,
} from "./types.ts";

/**
 * Shared Natural Earth world-map geometry and country/city renderer for node
 * maps. Choropleth paths, zoom transform, dimming, markers and anchor
 * selection follow Bklit UI's choropleth chart (commit
 * a71feb4cd05a830388902c2e16de6d6e0a2345ec).
 *
 * @license
 * MIT License
 *
 * Copyright (c) 2026 uixmat
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

export interface FpNodePlace {
  /** Country associated with this node location. */
  country: string;
  /** City associated with this node location. */
  city: string;
  /** Latitude in degrees. */
  latitude: number;
  /** Longitude in degrees. */
  longitude: number;
  /** Number of items represented by this entry. */
  count: number;
  /** Node versions reported at this location. */
  versions: Record<string, number>;
}

export type FpNodeMapKind = "countries" | "cities";

export interface FpNodeMapOptions extends FpChartCommonOptions {
  shading: boolean;
}

interface GeoPolygon {
  type: "Polygon";
  coordinates: number[][][];
}

interface GeoMultiPolygon {
  type: "MultiPolygon";
  coordinates: number[][][][];
}

interface GeoCountry {
  type: "Feature";
  id?: string | number;
  geometry: GeoPolygon | GeoMultiPolygon;
  properties: { name: string };
}

interface GeoCollection {
  type: "FeatureCollection";
  features: GeoCountry[];
}

interface GeoTopology {
  objects: {
    countries: unknown;
  };
}

interface GeoTally {
  key: string;
  code: string;
  name: string;
  city?: string;
  longitude: number;
  latitude: number;
  count: number;
  versions: Record<string, number>;
}

interface GeoShapes {
  width: number;
  height: number;
  paths: string[];
  anchors: [number, number][];
  locate(longitude: number, latitude: number): [number, number];
}

const GEO_ANTARCTICA = "010";
const geoTopology = atlas as GeoTopology;
const geoWorld = (
  feature(geoTopology as never, geoTopology.objects.countries as never) as unknown as GeoCollection
).features.filter((item) => String(item.id) !== GEO_ANTARCTICA);
const geoSphere: GeoCollection = { type: "FeatureCollection", features: geoWorld };
const geoShapeIds = new Set(geoWorld.map((item) => String(item.id)));
const geoRegions = new Intl.DisplayNames(["en"], { type: "region" });

const GEO_STEP = 1.8;
const GEO_CLOSEST = 8;
const GEO_DRAG = 4;
const GEO_REACH = 16;
const GEO_BANDS: [from: number, text: string][] = [
  [1, "1 to 2"],
  [3, "3 to 5"],
  [6, "6 to 11"],
  [12, "12 or more"],
];

const geoLevelOf = (count: number): number => GEO_BANDS.filter(([from]) => count >= from).length;
const geoPlural = (count: number): string =>
  count === 0 ? "No nodes" : `${count} ${count === 1 ? "node" : "nodes"}`;
const geoRadiusOf = (count: number, width: number): number =>
  count === 0 ? 3.5 : (2.5 + Math.sqrt(count) * 2.3) * (width < 500 ? 0.7 : 1);

function geoCompareVersion(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return b.localeCompare(a);
}

function geoSortedVersions(places: readonly FpNodePlace[]): string[] {
  const all = new Set<string>();
  for (const place of places) {
    for (const [version, count] of Object.entries(place.versions ?? {})) {
      if (count > 0) all.add(version);
    }
  }
  return [...all].sort(geoCompareVersion);
}

const geoVersionRows = (versions: Record<string, number>, order: string[]): string[] =>
  order
    .filter((version) => versions[version])
    .map((version) => `v${version}: ${versions[version]}`);

const geoRowsOf = (
  count: number,
  versions: Record<string, number>,
  order: string[],
): FpChartReadRow[] => [
  { text: geoPlural(count), tone: count ? "znn" : undefined },
  ...geoVersionRows(versions, order).map((text) => ({ text })),
];

const geoMergeVersions = (into: Record<string, number>, from: Record<string, number>): void => {
  for (const [version, count] of Object.entries(from ?? {})) {
    into[version] = (into[version] ?? 0) + count;
  }
};

const geoBySize = (a: GeoTally, b: GeoTally): number =>
  b.count - a.count || a.name.localeCompare(b.name);

function geoTally(places: readonly FpNodePlace[], kind: FpNodeMapKind): GeoTally[] {
  const groups = new Map<string, GeoTally>();
  for (const item of places) {
    const country = geoRegions.of(item.country) ?? item.country;
    const key = kind === "countries" ? item.country : `${item.country}-${item.city}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        code: item.country,
        name: country,
        city: kind === "cities" ? item.city : undefined,
        longitude: item.longitude,
        latitude: item.latitude,
        count: 0,
        versions: {},
      };
      groups.set(key, group);
    }
    group.count += item.count;
    geoMergeVersions(group.versions, item.versions);
  }
  return [...groups.values()].sort(geoBySize);
}

const geoDrawn = (item: GeoTally): boolean =>
  geoShapeIds.has(NUMERIC_BY_ALPHA2.get(item.code) ?? "");

function geoMainland(item: GeoCountry): GeoCountry {
  if (item.geometry.type !== "MultiPolygon") return item;
  const parts = item.geometry.coordinates.map((coordinates): GeoPolygon => ({
    type: "Polygon",
    coordinates,
  }));
  const largest = parts.reduce((a, b) => (geoArea(b as never) > geoArea(a as never) ? b : a));
  return { ...item, geometry: largest };
}

function geoShapesFor(width: number): GeoShapes {
  const projection = geoNaturalEarth1().fitWidth(width, geoSphere as never);
  const path = geoPath(projection);
  const [[, top], [, bottom]] = path.bounds(geoSphere as never);
  const [x, y] = projection.translate();
  projection.translate([x, y - top]);
  return {
    width,
    height: Math.ceil(bottom - top),
    paths: geoWorld.map((item) => path(item as never) ?? ""),
    anchors: geoWorld.map((item) => path.centroid(geoMainland(item) as never)),
    locate: (longitude, latitude) => projection([longitude, latitude])!,
  };
}

function geoHashSeed(key: string): [number, number] {
  let h = 2_166_136_261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16_777_619);
  const u = h >>> 0;
  return [((u >>> 12) % 2000) / 100, (u % 6283) / 1000];
}

function geoLegend(kind: FpNodeMapKind, width: number): HTMLElement {
  const scale = chartHtml("div", "ct-scale ct-map-legend");
  scale.dataset.tone = "znn";
  const entry = (swatch: HTMLElement, text: string): void => {
    const item = chartHtml("span", "ct-key", scale);
    item.append(swatch);
    chartHtml("span", "", item, text);
  };
  if (kind === "countries") {
    chartHtml("span", "", scale, "Nodes");
    const none = chartHtml("span", "ct-swatch-level");
    none.dataset.level = "0";
    entry(none, "None");
    GEO_BANDS.forEach(([, text], i) => {
      const swatch = chartHtml("span", "ct-swatch-level");
      swatch.dataset.level = String(i + 1);
      entry(swatch, text);
    });
  } else {
    chartHtml("span", "", scale, "Nodes per city");
    for (const count of [0, 1, 5, 15]) {
      const swatch = chartHtml("span", count ? "ct-map-size" : "ct-map-size ct-map-none");
      swatch.style.inlineSize = swatch.style.blockSize = `${geoRadiusOf(count, width) * 2}px`;
      entry(swatch, count ? String(count) : "None");
    }
  }
  return scale;
}

function geoTableView(
  kind: FpNodeMapKind,
  items: GeoTally[],
  versionOrder: string[],
): HTMLDetailsElement {
  const view = chartHtml("details", "ct-map-table");
  chartHtml("summary", "", view, "Show as table");
  const table = chartHtml("table", "ct-table", view);
  chartHtml(
    "caption",
    "ct-summary",
    table,
    kind === "countries" ? "Nodes by country" : "Nodes by city",
  );
  const head = chartHtml("tr", "", chartHtml("thead", "", table));
  const columns = kind === "countries" ? ["Country"] : ["City", "Country"];
  for (const column of [...columns, "Nodes", "Versions"]) {
    chartHtml("th", "", head, column).scope = "col";
  }
  const body = chartHtml("tbody", "", table);
  for (const item of items) {
    const row = chartHtml("tr", "", body);
    chartHtml("th", "", row, item.city ?? item.name).scope = "row";
    if (kind === "cities") chartHtml("td", "", row, item.name);
    chartHtml("td", "", row, String(item.count));
    const cell = chartHtml("td", "", row);
    const versions = geoVersionRows(item.versions, versionOrder);
    if (!versions.length) chartHtml("span", "ct-map-line", cell, "None");
    for (const text of versions) chartHtml("span", "ct-map-line", cell, text);
  }
  if (kind === "countries") {
    chartHtml("p", "ct-map-source", view, "Countries not listed have no nodes.");
  }
  return view;
}

export function mountNodeMap(
  host: HTMLElement,
  kind: FpNodeMapKind,
  places: FpNodePlace[],
  overrides: Partial<FpNodeMapOptions> = {},
): FpChartHandle<FpNodePlace[], FpNodeMapOptions> {
  const view = { k: 1, x: 0.5, y: 0.5 };
  let shapes: GeoShapes | null = null;
  let frame = { width: 0, height: 0 };
  let apply = (): void => {};
  let items: GeoTally[] = [];
  let versionOrder: string[] = [];
  let tableOpen = false;
  let restore = (): void => {};
  let focus: [number, number] | null = null;
  let handle: FpChartHandle<FpNodePlace[], FpNodeMapOptions> | null = null;
  const abort = new AbortController();
  const { signal } = abort;

  const zoomGroup = document.createElement("fp-button-group");
  zoomGroup.className = "ct-zoom ct-map-zoom";
  zoomGroup.setAttribute("label", "Zoom");
  zoomGroup.setAttribute("orientation", "vertical");
  const button = (icon: string, label: string, run: () => void): HTMLElement => {
    const node = document.createElement("fp-icon-button");
    node.setAttribute("size", "s");
    node.setAttribute("icon", icon);
    node.setAttribute("label", label);
    node.addEventListener(
      "click",
      () => {
        if (!node.hasAttribute("disabled")) run();
      },
      { signal },
    );
    zoomGroup.append(node);
    return node;
  };

  const zoomTo = (k: number, centre?: [number, number]): void => {
    if (!shapes) return;
    view.k = Math.max(1, Math.min(GEO_CLOSEST, k));
    if (centre) {
      view.x = centre[0] / shapes.width;
      view.y = centre[1] / shapes.height;
    }
    apply();
  };
  const reset = (): void => {
    view.x = view.y = 0.5;
    zoomTo(1);
  };
  const zoomIn = button("magnifying-glass-plus", "Zoom in", () =>
    zoomTo(view.k * GEO_STEP, view.k === 1 ? (focus ?? undefined) : undefined),
  );
  const zoomOut = button("magnifying-glass-minus", "Zoom out", () => zoomTo(view.k / GEO_STEP));
  const zoomReset = button("arrows-out", "Reset zoom", reset);

  const offset = (): [number, number] => {
    const axis = (at: number, size: number, room: number): number => {
      const content = size * view.k;
      if (content <= room) return (room - content) / 2;
      return Math.max(room - content, Math.min(0, room / 2 - at * content));
    };
    return [axis(view.x, shapes!.width, frame.width), axis(view.y, shapes!.height, frame.height)];
  };
  const settle = (): void => {
    const [tx, ty] = offset();
    const settled = (shift: number, size: number, room: number, at: number): number => {
      const content = size * view.k;
      return content <= room ? at : (room / 2 - shift) / content;
    };
    view.x = settled(tx, shapes!.width, frame.width, view.x);
    view.y = settled(ty, shapes!.height, frame.height, view.y);
  };

  const definition: FpChartDefinition<FpNodePlace[], FpNodeMapOptions> = {
    name: kind === "countries" ? "Nodes by country" : "Nodes by city",
    title: kind === "countries" ? "Nodes by country" : "Nodes by city",
    defaults: { ...CHART_COMMON_DEFAULTS, shading: true },
    isEmpty: (next) => next.length === 0,
    toolbar: () => ({
      element: zoomGroup,
      sync(options, next) {
        zoomGroup.hidden = options.loading || Boolean(options.error) || next.length === 0;
      },
    }),
    footer() {
      const footer = chartHtml("div", "ct-map-footer");
      footer.append(geoLegend(kind, frame.width));
      const hidden = kind === "countries" ? items.filter((item) => !geoDrawn(item)) : [];
      if (hidden.length) {
        const list = hidden.map((item) => `${item.name}, ${geoPlural(item.count).toLowerCase()}`);
        chartHtml(
          "p",
          "ct-map-source",
          footer,
          `Not drawn on this map: ${list.join("; ")}. See the city map or the table.`,
        );
      }
      chartHtml(
        "p",
        "ct-map-source",
        footer,
        "Country shapes: Natural Earth, public domain, from world-atlas 2.0.2.",
      );
      const table = geoTableView(kind, items, versionOrder);
      table.open = tableOpen;
      table.addEventListener("toggle", () => (tableOpen = table.open));
      footer.append(table);
      return footer;
    },
    draw({ canvas, width, data: next, options }) {
      if (shapes?.width !== width) shapes = geoShapesFor(width);
      const map = shapes;
      frame = {
        width,
        height: Math.max(map.height, Math.min(240, Math.round(width * 0.66))),
      };
      versionOrder = geoSortedVersions(next);
      items = geoTally(next, kind);
      const countries = kind === "countries" ? items : geoTally(next, "countries");
      const byShape = new Map(
        countries.map((item) => [NUMERIC_BY_ALPHA2.get(item.code) ?? "", item]),
      );

      const land = chartSvg("g", { class: "ct-map-land" }, canvas);
      land.dataset.tone = "znn";
      const shaded = kind === "countries" || options.shading;
      const nodes = geoWorld.map((item, i) => {
        const count = byShape.get(String(item.id))?.count ?? 0;
        const node = chartSvg("path", { class: "ct-map-country", d: map.paths[i]! }, land);
        if (kind === "countries") node.classList.add("ct-item");
        node.dataset.level = String(shaded ? geoLevelOf(count) : 0);
        return node;
      });
      const outline = chartSvg("path", { class: "ct-map-outline" }, land);

      const points: FpChartReadPoint[] = [];
      const anchors: [number, number][] = [];
      const radii: number[] = [];
      const listed: number[] = [];
      let dots: SVGGElement[] = [];
      if (kind === "countries") {
        for (const item of items.filter(geoDrawn)) {
          const id = NUMERIC_BY_ALPHA2.get(item.code)!;
          const at = geoWorld.findIndex((country) => String(country.id) === id);
          listed.push(at);
          anchors.push(map.anchors[at]!);
          points.push({
            key: item.key,
            x: 0,
            y: 0,
            title: item.name,
            rows: geoRowsOf(item.count, item.versions, versionOrder),
          });
        }
        points.push({ key: "other", x: 0, y: 0, title: "", rows: geoRowsOf(0, {}, versionOrder) });
        anchors.push([map.width / 2, map.height / 2]);
      } else {
        const layer = chartSvg("g", { class: "ct-map-dots" }, canvas);
        layer.dataset.tone = "znn";
        dots = items.map((item) => {
          const radius = geoRadiusOf(item.count, width);
          const dot = chartSvg("g", { class: "ct-map-dot ct-item" }, layer);
          const [ft, fs] = geoHashSeed(item.key);
          if (item.count) {
            chartSvg("path", { class: "ct-halo", d: dropletPath(0, 0, radius + 4, ft, fs) }, dot);
          }
          chartSvg(
            "path",
            {
              class: item.count ? "ct-map-mark" : "ct-map-mark ct-map-none",
              d: dropletPath(0, 0, radius, ft, fs),
            },
            dot,
          );
          radii.push(radius);
          anchors.push(map.locate(item.longitude, item.latitude));
          points.push({
            key: item.key,
            x: 0,
            y: 0,
            title: `${item.city}, ${item.name}`,
            rows: geoRowsOf(item.count, item.versions, versionOrder),
          });
          return dot;
        });
      }
      const last = kind === "countries" ? listed.length - 1 : points.length - 1;

      const screen = ([x, y]: [number, number]): [number, number] => {
        const [tx, ty] = offset();
        return [x * view.k + tx, y * view.k + ty];
      };
      restore = () => {
        points.forEach((item, i) => ([item.x, item.y] = screen(anchors[i]!)));
      };
      apply = () => {
        const [tx, ty] = offset();
        land.style.transform = `translate(${tx}px, ${ty}px) scale(${view.k})`;
        dots.forEach((dot, i) => {
          const [x, y] = screen(anchors[i]!);
          dot.style.transform = `translate(${x}px, ${y}px)`;
        });
        restore();
        const plot = canvas.parentElement!;
        plot.toggleAttribute("data-zoomed", view.k > 1);
        zoomIn.toggleAttribute("disabled", view.k >= GEO_CLOSEST);
        zoomOut.toggleAttribute("disabled", view.k <= 1);
        zoomReset.toggleAttribute("disabled", view.k <= 1);
      };
      apply();
      focus = anchors[0] ?? null;

      const inside = (at: number, x: number, y: number): boolean => {
        const [tx, ty] = offset();
        return nodes[at]!.isPointInFill(new DOMPoint((x - tx) / view.k, (y - ty) / view.k));
      };
      const findCountry = (x: number, y: number): number => {
        const hit = geoWorld.findIndex((_, i) => inside(i, x, y));
        if (hit < 0) return -1;
        let at = listed.indexOf(hit);
        if (at < 0) {
          at = listed.length;
          const other = points[at]!;
          other.key = `other-${hit}`;
          other.title = geoWorld[hit]!.properties.name;
          anchors[at] = map.anchors[hit]!;
        }
        points[at]!.x = x;
        points[at]!.y = y;
        return at;
      };
      const findCity = (x: number, y: number): number => {
        let best = -1;
        let near = Infinity;
        points.forEach((item, i) => {
          const distance = Math.hypot(item.x - x, item.y - y);
          if (distance <= Math.max(radii[i]! + 3, GEO_REACH) && distance < near) {
            best = i;
            near = distance;
          }
        });
        return best;
      };

      const reveal = (at: number): void => {
        const [x, y] = screen(anchors[at]!);
        if (x >= 0 && x <= frame.width && y >= 0 && y <= frame.height) return;
        zoomTo(view.k, anchors[at]!);
      };
      const step = (from: number, key: string): number | undefined => {
        if (key === "+" || key === "=" || key === "-" || key === "0") {
          if (key === "0") reset();
          else zoomTo(key === "-" ? view.k / GEO_STEP : view.k * GEO_STEP, anchors[from]!);
          queueMicrotask(() => {
            const active = handle?.activeKey ?? null;
            handle?.hover(null);
            handle?.hover(active);
          });
          return from;
        }
        const to = {
          ArrowLeft: from - 1,
          ArrowUp: from - 1,
          ArrowRight: from + 1,
          ArrowDown: from + 1,
          Home: 0,
          End: last,
        }[key];
        if (to === undefined || last < 0) return undefined;
        const at = Math.max(0, Math.min(last, to));
        restore();
        reveal(at);
        return at;
      };

      const withNodes = countries.filter((item) => item.count > 0);
      const total = withNodes.reduce((sum, item) => sum + item.count, 0);
      const topVersion = versionOrder[0];
      const latest = topVersion
        ? withNodes.reduce((sum, item) => sum + (item.versions[topVersion] ?? 0), 0)
        : 0;
      const cities = next.filter((item) => item.count > 0).length;
      if (kind === "countries") {
        queueMicrotask(() =>
          canvas.parentElement?.setAttribute("aria-valuemax", String(Math.max(0, last))),
        );
      }

      const mapStats: [string, string][] = [
        ["Nodes", String(total)],
        ["Countries", String(withNodes.length)],
        ["Cities", String(cities)],
        ...(topVersion
          ? [
              [
                `On v${topVersion}`,
                total ? `${Math.round((latest / total) * 100)}%` : "No nodes",
              ] as [string, string],
            ]
          : []),
      ];

      return {
        height: frame.height,
        stats: mapStats,
        summary: total
          ? `${geoPlural(total)} in ${withNodes.length} countries and ${cities} cities. Most are in ${withNodes[0]!.name} with ${withNodes[0]!.count}.`
          : "No nodes anywhere.",
        scene: {
          points,
          rest: 0,
          find: kind === "countries" ? findCountry : findCity,
          step,
          mark(index) {
            const item = index < 0 ? undefined : points[index];
            if (item) focus = anchors[index]!;
            const at =
              kind !== "countries" || !item
                ? -1
                : item.key.startsWith("other-")
                  ? Number(item.key.slice(6))
                  : listed[index]!;
            nodes.forEach((node, i) => node.toggleAttribute("data-active", i === at));
            outline.setAttribute("d", at < 0 ? "" : map.paths[at]!);
            dots.forEach((dot, i) => dot.toggleAttribute("data-active", i === index));
          },
        },
      };
    },
  };

  handle = mountChartEngine(host, definition, places, overrides);
  const plot = host.querySelector<HTMLElement>(".ct-plot")!;
  let drag: { x: number; y: number; moved: boolean } | null = null;
  plot.addEventListener("focus", () => restore(), { signal });
  plot.addEventListener(
    "pointerleave",
    (event) => {
      if (event.pointerType !== "touch") restore();
    },
    { signal },
  );
  plot.addEventListener(
    "pointerdown",
    (event) => {
      if (view.k > 1 && event.button === 0)
        drag = { x: event.clientX, y: event.clientY, moved: false };
    },
    { signal },
  );
  plot.addEventListener(
    "pointermove",
    (event) => {
      if (!drag || !shapes) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < GEO_DRAG) return;
        drag.moved = true;
        plot.setPointerCapture(event.pointerId);
        plot.setAttribute("data-dragging", "");
      }
      handle!.hover(null);
      drag.x = event.clientX;
      drag.y = event.clientY;
      view.x -= dx / (shapes.width * view.k);
      view.y -= dy / (shapes.height * view.k);
      settle();
      apply();
    },
    { signal },
  );
  const drop = (): void => {
    drag = null;
    plot.removeAttribute("data-dragging");
  };
  plot.addEventListener("pointerup", drop, { signal });
  plot.addEventListener("pointercancel", drop, { signal });

  return {
    update: handle.update,
    hover: handle.hover,
    get activeKey() {
      return handle!.activeKey;
    },
    get options() {
      return handle!.options;
    },
    get animating() {
      return handle!.animating;
    },
    dispose() {
      abort.abort();
      handle!.dispose();
    },
  };
}
