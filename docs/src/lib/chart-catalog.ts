import { shortTokenStandard } from "../../../packages/components/src/runtime/amount.ts";
import { QSR, ZNN } from "../data/charts/amount.ts";
import {
  activity,
  balanceData,
  dailyData,
  epochData,
  holderBubbles,
  holders,
  hourlyCounts,
  pillarRows,
  rings,
  scatterData,
  sparkRows,
  supply,
  whoHolds,
} from "../data/charts/data.ts";
import { nodePlaces } from "../data/charts/map-data.ts";

export interface ChartDocEntry {
  slug: string;
  tag: string;
  item: string;
  omit: string[];
  options: Record<string, string[]>;
  hero: string;
  preview: string;
  dataHtml: string;
  dataTs: string;
  dataNote: string;
  fields: { name: string; type: string; description: string }[];
}

const DECIMALS_FIELD = {
  name: "decimals",
  type: "number",
  description:
    "Number of decimal places in each raw amount. For example, with 8 places, `100000000` means one token.",
};

const BAR_FIELDS = [
  {
    name: "data",
    type: "FpBarRow[]",
    description:
      "One bar per row, in display order. Give each a unique `key`, a short axis `label`, a longer `title` and an integer string `value` (or `null` for missing).",
  },
  { name: "unit", type: "string", description: "Name of the quantity counted." },
  DECIMALS_FIELD,
];

const GROUP_FIELDS = [
  {
    name: "data",
    type: "FpHolderGroup[]",
    description:
      "Give each group a unique `key` and a `name`. Supply either a list of `holders` (`{ address, balance }`) or a combined `balance` and numeric `count`.",
  },
  { name: "symbol", type: "string", description: "Ticker used when displaying amounts." },
  DECIMALS_FIELD,
];

const PLACE_FIELDS = [
  {
    name: "data",
    type: "FpNodePlace[]",
    description:
      "One entry per city with two-letter `country` code, `city`, `latitude`, `longitude`, `count` and `versions` (`Record<string, number>`).",
  },
];

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function sparkGridMarkup(forPreview: boolean): string {
  const cards = sparkRows
    .map((row, index) => {
      const tokenKind =
        row.tokenStandard === ZNN ? "znn" : row.tokenStandard === QSR ? "qsr" : "zts";
      const target = forPreview && index === 0 ? " data-playground-target" : "";
      const key = forPreview ? ` data-playground-key="${index}"` : "";
      const defaults = forPreview ? " dots glow interactive" : "";
      return [
        `<div class="ct-token" data-spark-card="${index}">`,
        `<div class="ct-token-head">`,
        `<fp-zts design="coin" size="s" token="${tokenKind}" symbol="${escapeAttr(row.name)}"></fp-zts>`,
        `<span class="ct-token-label"><span class="ct-token-name">${escapeAttr(row.name)}</span><span class="ct-token-zts">${escapeAttr(shortTokenStandard(row.tokenStandard))}</span></span>`,
        `</div>`,
        `<div class="ct-micro"><fp-sparkline-chart data-chart-demo="sparkline" data-chart-index="${index}" name="${escapeAttr(row.name)}" tone="${row.tone}" decimals="${row.decimals}"${defaults}${target}${key}></fp-sparkline-chart></div>`,
        `<div class="ct-token-foot">`,
        `<span class="ct-token-when" data-spark-when>30 days</span>`,
        `<span class="ct-token-reading">`,
        `<span class="ct-token-value" data-spark-figure><fp-amount decimals="${row.decimals}" symbol="${escapeAttr(row.name)}" token="${escapeAttr(row.tokenStandard)}" bare roll short></fp-amount> <span class="ct-token-unit">${escapeAttr(row.name)}</span></span>`,
        `<span class="ct-token-value" data-spark-missing hidden>No data</span>`,
        `<span class="ct-token-change" data-spark-delta></span>`,
        `</span>`,
        `</div>`,
        `</div>`,
      ].join("");
    })
    .join("");
  return `<div class="ct-tokens" data-pagefind-ignore><div class="ct-head"><span class="ct-title">Volume per day, last 30 days</span></div><div class="ct-token-grid">${cards}</div></div>`;
}

const firstBalance = balanceData.series[0];
const sampleHolders = whoHolds.groups.map((g) =>
  "holders" in g ? { ...g, holders: g.holders.slice(0, 2) } : g,
);
const sampleLiquidSeries = [
  {
    key: "znn",
    label: "ZNN",
    tone: "znn",
    rows: dailyData.rows
      .filter((row) => dailyData.symbols[row.tokenStandard] === "ZNN")
      .slice(-3)
      .map((row) => ({ utcDay: row.utcDay, count: row.transactionCount })),
  },
];

export const chartCatalog: Record<string, ChartDocEntry> = {
  balance: {
    slug: "balance",
    tag: "fp-balance-chart",
    item: "balance-chart",
    omit: ["text", "data"],
    options: {
      range: ["30d", "90d", "1y", "all"],
      placement: ["below", "top-left", "top-right"],
      curve: ["monotone", "linear", "step"],
    },
    hero: `<fp-balance-chart data-chart-demo="balance"></fp-balance-chart>`,
    preview: `<fp-balance-chart data-chart-demo="balance" glow area dots zero interactive data-playground-target data-playground-key="0"></fp-balance-chart>`,
    dataHtml: `<fp-balance-chart range="1y"></fp-balance-chart>`,
    dataTs: `const chart = document.querySelector("fp-balance-chart");\nchart.data = ${JSON.stringify([{ ...firstBalance, rows: firstBalance.rows.slice(-3) }], null, 2)};`,
    dataNote: "Set `data` to an array of token series, as a property or JSON attribute.",
    fields: [
      {
        name: "data",
        type: "FpBalanceSeries[]",
        description:
          "Supply one series per token with `tokenStandard`, `symbol`, `decimals` and daily `rows`.",
      },
      {
        name: "rows[].utcDay",
        type: "string",
        description: "UTC date in YYYY-MM-DD format. Leave out days with no observation.",
      },
      {
        name: "rows[].balance",
        type: "string",
        description: "End-of-day balance in the smallest token unit, as an integer string.",
      },
    ],
  },
  epochs: {
    slug: "epochs",
    tag: "fp-epoch-bars-chart",
    item: "epoch-bars-chart",
    omit: ["text", "data"],
    options: {
      shape: ["rounded", "prism"],
      tone: ["znn", "qsr", "neutral", "loss", "alt1", "alt2"],
    },
    hero: `<fp-epoch-bars-chart data-chart-demo="epochs" data-chart-selectable highlight="1859"></fp-epoch-bars-chart>`,
    preview: `<fp-epoch-bars-chart data-chart-demo="epochs" data-chart-selectable highlight="1859" values interactive data-playground-target data-playground-key="0"></fp-epoch-bars-chart>`,
    dataHtml: `<fp-epoch-bars-chart highlight="1859"></fp-epoch-bars-chart>`,
    dataTs: `const chart = document.querySelector("fp-epoch-bars-chart");\nchart.data = ${JSON.stringify(epochData.rows.slice(-3), null, 2)};`,
    dataNote: "Set `data` to an array of epoch rows, as a property or JSON attribute.",
    fields: BAR_FIELDS,
  },
  table: {
    slug: "table",
    tag: "fp-pillar-table-chart",
    item: "pillar-table-chart",
    omit: ["text", "data"],
    options: {
      tone: ["znn", "qsr", "neutral", "loss", "alt1", "alt2"],
    },
    hero: `<fp-pillar-table-chart data-chart-demo="table"></fp-pillar-table-chart>`,
    preview: `<fp-pillar-table-chart data-chart-demo="table" interactive data-playground-target data-playground-key="0"></fp-pillar-table-chart>`,
    dataHtml: `<fp-pillar-table-chart></fp-pillar-table-chart>`,
    dataTs: `const chart = document.querySelector("fp-pillar-table-chart");\nchart.data = ${JSON.stringify([{ ...pillarRows[0], epochs: pillarRows[0].epochs.slice(-2) }], null, 2)};`,
    dataNote: "Set `data` to an array of pillar rows, as a property or JSON attribute.",
    fields: [
      {
        name: "data[].name",
        type: "string",
        description: "Unique pillar name. The table uses it to match rows on updates.",
      },
      {
        name: "data[].weight",
        type: "string",
        description:
          "Delegated ZNN in raw units with eight decimal places. The largest weight sets the scale.",
      },
      {
        name: "data[].epochs",
        type: "FpPillarEpochRow[]",
        description:
          "Pair each numeric `epoch` with `producedMomentums` and `expectedMomentums` as integer strings. Use `null` for missing observations.",
      },
    ],
  },
  hourly: {
    slug: "hourly",
    tag: "fp-hourly-bars-chart",
    item: "hourly-bars-chart",
    omit: ["text", "data"],
    options: {
      shape: ["prism", "rounded"],
      bucket: ["2", "1"],
      tone: ["znn", "qsr", "neutral", "loss", "alt1", "alt2"],
    },
    hero: `<fp-hourly-bars-chart data-chart-demo="hourly" data-chart-selectable></fp-hourly-bars-chart>`,
    preview: `<fp-hourly-bars-chart data-chart-demo="hourly" data-chart-selectable values axis interactive data-playground-target data-playground-key="0"></fp-hourly-bars-chart>`,
    dataHtml: `<fp-hourly-bars-chart bucket="2"></fp-hourly-bars-chart>`,
    dataTs: `const chart = document.querySelector("fp-hourly-bars-chart");\nchart.data = ${JSON.stringify(hourlyCounts.slice(-6))};`,
    dataNote:
      "Set `data` to an array of hourly counts or pre-bucketed `FpBarRow` entries, as a property or JSON attribute.",
    fields: [
      {
        name: "data",
        type: "(number | FpBarRow)[]",
        description:
          "Hourly counts in chronological order (grouped automatically by `bucket`), or explicit `FpBarRow` entries.",
      },
      { name: "unit", type: "string", description: "Name of the quantity counted." },
      DECIMALS_FIELD,
    ],
  },
  rings: {
    slug: "rings",
    tag: "fp-share-ring-chart",
    item: "share-ring-chart",
    omit: ["text", "data"],
    options: {
      perspective: ["isometric", "flat"],
      cap: ["butt", "round"],
      centre: ["share", "amount"],
    },
    hero: `<div class="ct-rings"><fp-share-ring-chart data-chart-demo="rings" data-chart-index="0" label="ZNN staked"></fp-share-ring-chart><fp-share-ring-chart data-chart-demo="rings" data-chart-index="1" label="QSR fused"></fp-share-ring-chart></div>`,
    preview: `<div class="ct-rings"><fp-share-ring-chart data-chart-demo="rings" data-chart-index="0" label="ZNN staked" interactive data-playground-target data-playground-key="0"></fp-share-ring-chart><fp-share-ring-chart data-chart-demo="rings" data-chart-index="1" label="QSR fused" interactive data-playground-key="1"></fp-share-ring-chart></div>`,
    dataHtml: `<fp-share-ring-chart label="ZNN staked"></fp-share-ring-chart>`,
    dataTs: `const chart = document.querySelector("fp-share-ring-chart");\nchart.data = ${JSON.stringify(rings[0], null, 2)};`,
    dataNote: "Set `data` to a ring object, as a property or JSON attribute.",
    fields: [
      { name: "tokenStandard", type: "string", description: "Identifier of the token." },
      { name: "symbol", type: "string", description: "Ticker used when displaying amounts." },
      DECIMALS_FIELD,
      {
        name: "part",
        type: "string",
        description: "Raw amount included in the highlighted share.",
      },
      {
        name: "total",
        type: "string",
        description: "Full supply in the same units, including the highlighted amount.",
      },
      { name: "partLabel", type: "string", description: "Name of the highlighted share." },
      { name: "restLabel", type: "string", description: "Name of the remaining share." },
    ],
  },
  composed: {
    slug: "composed",
    tag: "fp-composed-chart",
    item: "composed-chart",
    omit: ["text", "data", "symbols"],
    options: {
      range: ["7d", "30d", "90d", "all"],
      bars: ["stacked", "grouped", "single"],
      curve: ["monotone", "linear", "step"],
    },
    hero: `<fp-composed-chart data-chart-demo="composed"></fp-composed-chart>`,
    preview: `<fp-composed-chart data-chart-demo="composed" glow interactive data-playground-target data-playground-key="0"></fp-composed-chart>`,
    dataHtml: `<fp-composed-chart range="30d"></fp-composed-chart>`,
    dataTs: `const chart = document.querySelector("fp-composed-chart");\nchart.symbols = ${JSON.stringify(dailyData.symbols, null, 2)};\nchart.data = ${JSON.stringify(dailyData.rows.slice(-4), null, 2)};`,
    dataNote: "Set `symbols` and `data`, as properties or JSON attributes.",
    fields: [
      {
        name: "symbols",
        type: "Record<string, string>",
        description:
          "Map token standards to tickers. The first token supplies the initial volume line.",
      },
      {
        name: "data",
        type: "FpDailyRow[]",
        description:
          "One row per UTC date and token with `utcDay`, `tokenStandard`, `transactionCount`, `volume` and optional `decimals`.",
      },
    ],
  },
  heatmap: {
    slug: "heatmap",
    tag: "fp-heatmap-chart",
    item: "heatmap-chart",
    omit: ["text", "data", "thresholds", "colors"],
    options: {
      scale: ["linear", "quantile", "thresholds"],
      tone: ["znn", "qsr"],
      separators: ["none", "month", "quarter"],
      narrow: ["recent", "scroll", "bin"],
    },
    hero: `<fp-heatmap-chart data-chart-demo="heatmap"></fp-heatmap-chart>`,
    preview: `<fp-heatmap-chart data-chart-demo="heatmap" legend interactive data-playground-target data-playground-key="0"></fp-heatmap-chart>`,
    dataHtml: `<fp-heatmap-chart unit="account blocks"></fp-heatmap-chart>`,
    dataTs: `const chart = document.querySelector("fp-heatmap-chart");\nchart.data = ${JSON.stringify(activity.rows.slice(-3), null, 2)};`,
    dataNote: "Set `data` to an array of daily rows, as a property or JSON attribute.",
    fields: [
      {
        name: "data",
        type: "FpHeatmapRow[]",
        description:
          "Pair each UTC date (`utcDay` in YYYY-MM-DD format) with a nonnegative integer string `value`.",
      },
      {
        name: "thresholds",
        type: "number[]",
        description: "Cutoffs used when `scale` is `thresholds`.",
      },
      {
        name: "colors",
        type: "string[] | null",
        description: "Optional custom array of five CSS colour values for levels 0 through 4.",
      },
    ],
  },
  treemap: {
    slug: "treemap",
    tag: "fp-treemap-chart",
    item: "treemap-chart",
    omit: ["text", "data"],
    options: {
      depth: ["2", "1"],
      colorby: ["rank", "group", "none"],
      labels: ["name-value", "name", "none"],
    },
    hero: `<div class="ct-pair"><fp-treemap-chart data-chart-demo="treemap" data-chart-index="0" label="Pillar weight share" symbol="ZNN" token="${ZNN}"></fp-treemap-chart><fp-treemap-chart data-chart-demo="treemap" data-chart-index="1" label="QSR holders" symbol="QSR" token="${QSR}"></fp-treemap-chart></div>`,
    preview: `<div class="ct-pair"><fp-treemap-chart data-chart-demo="treemap" data-chart-index="0" label="Pillar weight share" symbol="ZNN" token="${ZNN}" sort interactive data-playground-target data-playground-key="0"></fp-treemap-chart><fp-treemap-chart data-chart-demo="treemap" data-chart-index="1" label="QSR holders" symbol="QSR" token="${QSR}" sort interactive data-playground-key="1"></fp-treemap-chart></div>`,
    dataHtml: `<fp-treemap-chart label="QSR holders" symbol="QSR" token="${QSR}"></fp-treemap-chart>`,
    dataTs: `const chart = document.querySelector("fp-treemap-chart");\nchart.data = ${JSON.stringify({ ...holders.root, children: holders.root.children?.slice(0, 2) }, null, 2)};`,
    dataNote: "Set `data` to a root `FpTreeNode` or child array, as a property or JSON attribute.",
    fields: [
      {
        name: "data",
        type: "FpTreeNode | FpTreeNode[]",
        description:
          "Start with a unique `key`, display `name` and `children`. Give each leaf an integer string `value`.",
      },
      { name: "symbol", type: "string", description: "Ticker used when displaying amounts." },
      { name: "token", type: "string", description: "Identifier of the token." },
      DECIMALS_FIELD,
    ],
  },
  holders: {
    slug: "holders",
    tag: "fp-holders-treemap-chart",
    item: "holders-treemap-chart",
    omit: ["text", "data"],
    options: {},
    hero: `<fp-holders-treemap-chart data-chart-demo="holders" symbol="ZNN" decimals="8"></fp-holders-treemap-chart>`,
    preview: `<fp-holders-treemap-chart data-chart-demo="holders" symbol="ZNN" decimals="8" interactive data-playground-target data-playground-key="0"></fp-holders-treemap-chart>`,
    dataHtml: `<fp-holders-treemap-chart symbol="ZNN" decimals="8"></fp-holders-treemap-chart>`,
    dataTs: `const chart = document.querySelector("fp-holders-treemap-chart");\nchart.data = ${JSON.stringify(sampleHolders, null, 2)};`,
    dataNote: "Set `data` to an array of holder groups, as a property or JSON attribute.",
    fields: GROUP_FIELDS,
  },
  bubbles: {
    slug: "bubbles",
    tag: "fp-holder-bubble-map",
    item: "holder-bubble-map",
    omit: ["text", "data", "others", "transfers"],
    options: {},
    hero: `<fp-holder-bubble-map data-chart-demo="bubbles" data-chart-selectable symbol="ZNN" decimals="8"></fp-holder-bubble-map><p class="ct-pick" role="status" data-bubbles-pick></p>`,
    preview: `<fp-holder-bubble-map data-chart-demo="bubbles" data-chart-selectable symbol="ZNN" decimals="8" links interactive data-playground-target data-playground-key="0"></fp-holder-bubble-map>`,
    dataHtml: `<fp-holder-bubble-map symbol="ZNN" decimals="8"></fp-holder-bubble-map>`,
    dataTs: `const chart = document.querySelector("fp-holder-bubble-map");\nchart.data = ${JSON.stringify(sampleHolders, null, 2)};\nchart.others = ${JSON.stringify(holderBubbles.others?.slice(0, 1) ?? [], null, 2)};\nchart.transfers = ${JSON.stringify(holderBubbles.links?.slice(0, 1) ?? [], null, 2)};`,
    dataNote:
      "Set `data`, and optionally `others` and `transfers`, as properties or JSON attributes.",
    fields: [
      ...GROUP_FIELDS,
      {
        name: "others",
        type: "FpHolder[]",
        description:
          "Optional individual accounts for the aggregate group. Its combined balance still counts toward the total.",
      },
      {
        name: "transfers",
        type: "FpHolderLink[]",
        description:
          "Optional pairs of `from` and `to` addresses. Both addresses need a visible bubble.",
      },
    ],
  },
  scatter: {
    slug: "scatter",
    tag: "fp-scatter-chart",
    item: "scatter-chart",
    omit: ["text", "data"],
    options: {
      x: ["weight", "delegatorCount", "momentumCount"],
      y: ["delegateRate", "ownerRate"],
      size: ["fixed", "delegatorCount"],
      color: ["one", "producing"],
      labels: ["selected", "all", "none"],
    },
    hero: `<fp-scatter-chart data-chart-demo="scatter"></fp-scatter-chart>`,
    preview: `<fp-scatter-chart data-chart-demo="scatter" interactive data-playground-target data-playground-key="0"></fp-scatter-chart>`,
    dataHtml: `<fp-scatter-chart x="weight" y="delegateRate"></fp-scatter-chart>`,
    dataTs: `const chart = document.querySelector("fp-scatter-chart");\nchart.data = ${JSON.stringify(scatterData.pillars.slice(0, 2), null, 2)};`,
    dataNote: "Set `data` to an array of pillar records, as a property or JSON attribute.",
    fields: [
      {
        name: "data",
        type: "FpScatterPillar[]",
        description:
          "Give each pillar a `name`, raw `weight`, integer strings for `delegatorCount` and `momentumCount`, a `producing` flag, and optional `delegateRate` / `ownerRate` fractions.",
      },
      DECIMALS_FIELD,
    ],
  },
  sparkline: {
    slug: "sparkline",
    tag: "fp-sparkline-chart",
    item: "sparkline-chart",
    omit: ["text", "data", "ydomain", "card"],
    options: {
      variant: ["line", "area", "bar"],
      curve: ["monotone", "linear", "step"],
      tone: ["znn", "qsr", "neutral", "loss", "alt1", "alt2"],
    },
    hero: sparkGridMarkup(false),
    preview: sparkGridMarkup(true),
    dataHtml: `<fp-sparkline-chart name="ZNN" tone="znn" decimals="8"></fp-sparkline-chart>`,
    dataTs: `const chart = document.querySelector("fp-sparkline-chart");\nchart.data = ${JSON.stringify(sparkRows[0].rows.slice(-3), null, 2)};`,
    dataNote: "Set `data` to an array of daily points, as a property or JSON attribute.",
    fields: [
      {
        name: "data",
        type: "FpSparkPoint[]",
        description:
          "List days in order as `{ utcDay, volume }`. Use raw integer strings for `volume` and `null` for a gap.",
      },
      {
        name: "ydomain",
        type: "[number, number] | null",
        description: "Optional fixed vertical domain to compare magnitudes across rows.",
      },
      DECIMALS_FIELD,
    ],
  },
  waterfall: {
    slug: "waterfall",
    tag: "fp-waterfall-chart",
    item: "waterfall-chart",
    omit: ["text", "data"],
    options: {
      baseline: ["auto", "zero"],
      gaintone: ["qsr", "znn", "neutral", "loss", "alt1", "alt2"],
      losstone: ["loss", "neutral", "znn", "qsr"],
      totaltone: ["neutral", "znn", "qsr"],
    },
    hero: `<fp-waterfall-chart data-chart-demo="waterfall" symbol="QSR" token="${QSR}" decimals="8"></fp-waterfall-chart>`,
    preview: `<fp-waterfall-chart data-chart-demo="waterfall" symbol="QSR" token="${QSR}" decimals="8" connectors values interactive data-playground-target data-playground-key="0"></fp-waterfall-chart>`,
    dataHtml: `<fp-waterfall-chart symbol="QSR" token="${QSR}" decimals="8"></fp-waterfall-chart>`,
    dataTs: `const chart = document.querySelector("fp-waterfall-chart");\nchart.data = ${JSON.stringify([...supply.steps.slice(0, 3), supply.steps.at(-1)], null, 2)};`,
    dataNote: "Set `data` to an array of supply steps, as a property or JSON attribute.",
    fields: [
      {
        name: "data",
        type: "FpSupplyStep[]",
        description:
          "Give each step a stable `key`, a `label`, a `type` (`initial`, `gain`, `loss`, `subtotal` or `total`) and positive raw `amount` for gains and losses.",
      },
      { name: "symbol", type: "string", description: "Ticker used when displaying amounts." },
      { name: "token", type: "string", description: "Identifier of the token." },
      DECIMALS_FIELD,
    ],
  },
  sankey: {
    slug: "sankey",
    tag: "fp-sankey-chart",
    item: "sankey-chart",
    omit: ["text", "data", "nodes"],
    options: {
      highlight: ["path", "adjacent"],
    },
    hero: `<fp-sankey-chart data-chart-demo="sankey" symbol="ZNN" token="${ZNN}" decimals="8"></fp-sankey-chart>`,
    preview: `<fp-sankey-chart data-chart-demo="sankey" symbol="ZNN" token="${ZNN}" decimals="8" gradient nodelabels interactive data-playground-target data-playground-key="0"></fp-sankey-chart>`,
    dataHtml: `<fp-sankey-chart symbol="ZNN" token="${ZNN}" decimals="8"></fp-sankey-chart>`,
    dataTs: `const chart = document.querySelector("fp-sankey-chart");\nchart.nodes = ["Ethereum", "Bridge", "Wallets"];\nchart.data = ${JSON.stringify(
      [
        { source: 0, target: 1, value: "500000000" },
        { source: 1, target: 2, value: "500000000" },
      ],
      null,
      2,
    )};`,
    dataNote: "Set `nodes` and `data`, as properties or JSON attributes.",
    fields: [
      {
        name: "nodes",
        type: "string[]",
        description: "Names of the sources, intermediate stops and destinations.",
      },
      {
        name: "data",
        type: "FpFlowLink[]",
        description:
          "Use zero-based node indices for `source` and `target` and a positive raw integer string for `value`. Avoid cycles.",
      },
      { name: "symbol", type: "string", description: "Ticker used when displaying amounts." },
      { name: "token", type: "string", description: "Identifier of the token." },
      DECIMALS_FIELD,
    ],
  },
  countries: {
    slug: "countries",
    tag: "fp-country-node-map",
    item: "country-node-map",
    omit: ["text", "data"],
    options: {},
    hero: `<fp-country-node-map data-chart-demo="countries"></fp-country-node-map>`,
    preview: `<fp-country-node-map data-chart-demo="countries" interactive data-playground-target data-playground-key="0"></fp-country-node-map>`,
    dataHtml: `<fp-country-node-map></fp-country-node-map>`,
    dataTs: `const chart = document.querySelector("fp-country-node-map");\nchart.data = ${JSON.stringify(nodePlaces.places.slice(0, 2), null, 2)};`,
    dataNote: "Set `data` to an array of city node places, as a property or JSON attribute.",
    fields: PLACE_FIELDS,
  },
  cities: {
    slug: "cities",
    tag: "fp-city-node-map",
    item: "city-node-map",
    omit: ["text", "data"],
    options: {},
    hero: `<fp-city-node-map data-chart-demo="cities"></fp-city-node-map>`,
    preview: `<fp-city-node-map data-chart-demo="cities" shading interactive data-playground-target data-playground-key="0"></fp-city-node-map>`,
    dataHtml: `<fp-city-node-map></fp-city-node-map>`,
    dataTs: `const chart = document.querySelector("fp-city-node-map");\nchart.data = ${JSON.stringify(nodePlaces.places.slice(0, 2), null, 2)};`,
    dataNote: "Set `data` to an array of city node places, as a property or JSON attribute.",
    fields: PLACE_FIELDS,
  },
  liquid: {
    slug: "liquid",
    tag: "fp-liquid-line-chart",
    item: "liquid-line-chart",
    omit: ["text", "data"],
    options: {
      range: ["30d", "90d", "1y"],
      curve: ["monotone", "linear", "step"],
      effect: ["assemble", "comet"],
      gradient: ["stroke", "fade-edges"],
      change: ["burst", "flow", "none"],
    },
    hero: `<fp-liquid-line-chart data-chart-demo="liquid"></fp-liquid-line-chart>`,
    preview: `<fp-liquid-line-chart data-chart-demo="liquid" halo glow reveal segment dots interactive data-playground-target data-playground-key="0"></fp-liquid-line-chart>`,
    dataHtml: `<fp-liquid-line-chart range="30d"></fp-liquid-line-chart>`,
    dataTs: `const chart = document.querySelector("fp-liquid-line-chart");\nchart.data = ${JSON.stringify(sampleLiquidSeries, null, 2)};`,
    dataNote: "Set `data` to an array of daily series, as a property or JSON attribute.",
    fields: [
      {
        name: "data",
        type: "FpLiquidSeries[]",
        description:
          "Give each series a unique `key`, display `label`, `tone` and daily `rows` (`{ utcDay, count }`).",
      },
    ],
  },
};

export function sampleLiquidData() {
  return [
    {
      key: "znn",
      label: "ZNN",
      tone: "znn" as const,
      rows: dailyData.rows
        .filter((row) => row.tokenStandard === ZNN)
        .map((row) => ({ utcDay: row.utcDay, count: row.transactionCount })),
    },
    {
      key: "qsr",
      label: "QSR",
      tone: "qsr" as const,
      rows: dailyData.rows
        .filter((row) => row.tokenStandard === QSR)
        .map((row) => ({ utcDay: row.utcDay, count: row.transactionCount })),
    },
  ];
}
