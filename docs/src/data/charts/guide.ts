import {
  activity,
  balanceData,
  dailyData,
  epochData,
  flows,
  holderBubbles,
  holders,
  hourlyCounts,
  hourlyData,
  pillarRows,
  rings,
  scatterData,
  sparkRows,
  supply,
  whoHolds,
} from "./data.ts";
import { nodePlaces } from "./map-data.ts";
import type { Control } from "./sections.ts";

type Field = [name: string, type: string, description: string];
interface Guide {
  usage: string;
  mount: string;
  dataType: string;
  example: unknown;
  fields: Field[];
  empty: string;
  reading: string;
}

const decimals: Field = [
  "decimals",
  "number",
  "Number of decimal places in each raw amount. For example, with 8 places, `100000000` means one token.",
];
const symbol: Field = ["symbol", "string", "Ticker used when displaying amounts."];
const token: Field = [
  "tokenStandard",
  "string",
  "Identifier of the token these amounts represent.",
];
const bars: Field[] = [
  [
    "rows",
    "BarRow[]",
    "One bar per row, in display order. Give each a unique `key`, a short axis `label` and a longer `title` for the readout.",
  ],
  [
    "rows[].value",
    "string | null",
    'Raw integer as a string. Use `null` for a missing observation and "0" for a measured zero.',
  ],
  ["unit", "string", "Name of the quantity counted."],
  decimals,
];
const groups: Field[] = [
  symbol,
  decimals,
  [
    "groups",
    "HolderGroup[]",
    "Give each group a unique `key` and a `name`. Supply either a list of `holders` or a combined `balance` and numeric `count`.",
  ],
  [
    "holders",
    "Holder[]",
    "Each entry pairs an account `address` with its `balance` in the token’s smallest unit, as a string.",
  ],
];
const places: Field[] = [
  ["places", "Place[]", "One entry per city. Use a two-letter `country` code and a `city` name."],
  [
    "latitude",
    "number",
    "Degrees north of the equator. Use negative values for the southern hemisphere.",
  ],
  [
    "longitude",
    "number",
    "Degrees east of Greenwich. Use negative values for the western hemisphere.",
  ],
  ["count", "number", "Total public nodes in the city."],
  [
    "versions",
    "Record<string, number>",
    "Node count for each software version. The counts should add up to `count`.",
  ],
];
const samplePlaces = { places: nodePlaces.places.slice(0, 2) };
const sampleHolders = {
  ...whoHolds,
  groups: whoHolds.groups.map((g) =>
    "holders" in g ? { ...g, holders: g.holders.slice(0, 2) } : g,
  ),
};
const first = balanceData.series[0];
const spark = sparkRows[0];
export const guides: Record<string, Guide> = {
  balance: {
    dataType: "BalanceData",
    mount: "createChart(host, balanceChart, data)",
    usage:
      "Use separate scales when one token balance is much larger than the other. Compare the direction of the lines and read the amounts above the plot for an exact comparison.",
    example: { series: [{ ...first, rows: first.rows.slice(-3) }] },
    fields: [
      [
        "series",
        "BalanceSeries[]",
        "Supply one series per token with its `tokenStandard`, `symbol`, `decimals` and daily `rows`.",
      ],
      ["utcDay", "string", "UTC date in YYYY-MM-DD format. Leave out days with no observation."],
      ["balance", "string", "End-of-day balance in the smallest token unit, as an integer string."],
    ],
    empty: "The chart is empty when every series has no rows.",
    reading: "Read both balances for the same day. Use the legend to isolate a token.",
  },
  epochs: {
    dataType: "BarsData",
    mount: 'createChart(host, barsChart("Momentums per epoch", {}), data)',
    usage:
      "Use one bar per epoch to compare production for a single pillar. Keep the latest epoch at the right so readers can find the current count.",
    example: { ...epochData, rows: epochData.rows.slice(-3) },
    fields: bars,
    empty: "An empty row list shows the empty state. A missing count still reserves its place.",
    reading: "Each reading gives the epoch and its momentum count.",
  },
  hourly: {
    dataType: "BarsData",
    mount: 'createChart(host, barsChart("Account blocks per hour", { axis: true }), data)',
    usage:
      "Use hourly bars to spot short bursts of activity. Switch to two-hour bars to compare broader periods. Each bar sums the counts in its interval.",
    example: hourlyData(hourlyCounts.slice(-6), 2),
    fields: bars,
    empty: "An empty row list shows the empty state.",
    reading:
      "The readout gives the time interval so readers can distinguish a single hour from a two-hour total.",
  },
  table: {
    dataType: "PillarRow[]",
    mount: "mountPillarTable(host, data)",
    usage:
      "Use the weight bar to compare pillars and the short bars to check how often each pillar met its target. Keep the same epochs in every row.",
    example: [{ ...pillarRows[0], epochs: pillarRows[0].epochs.slice(-2) }],
    fields: [
      ["name", "string", "Unique pillar name. The table uses it to match rows on updates."],
      [
        "weight",
        "string",
        "Delegated ZNN in raw units with eight decimal places. The largest weight sets the scale.",
      ],
      [
        "epochs",
        "EpochRow[]",
        "Pair each numeric `epoch` with `producedMomentums` and `expectedMomentums` as integer strings. Use `null` for missing observations.",
      ],
    ],
    empty:
      "An empty epoch list leaves the weight visible. A produced count of zero marks a missed epoch.",
    reading:
      "Keep the legend visible when readers need to distinguish a missed epoch from a missing observation.",
  },
  rings: {
    dataType: "RingData",
    mount: 'createChart(host, ringChart("ZNN staked"), data)',
    usage:
      "Use a ring for one part of a known total. Compare the percentages across tokens, since each ring uses its own supply as the denominator.",
    example: rings[0],
    fields: [
      token,
      symbol,
      decimals,
      ["part", "string", "Raw amount included in the highlighted share."],
      ["total", "string", "Full supply in the same units, including the highlighted amount."],
      ["partLabel", "string", "Name of the highlighted share."],
      ["restLabel", "string", "Name of the remaining share."],
    ],
    empty:
      "A zero total shows the empty state. A zero part with a positive total is a valid share.",
    reading: "Each ring names both shares. Read the amount alongside its percentage.",
  },
  composed: {
    dataType: "DailyData",
    mount: "createChart(host, composedChart, data)",
    usage:
      "Use the bars to compare transaction counts and the line to follow volume. A day with many transactions can still have low volume. Read the left scale for counts and the right scale for volume.",
    example: { ...dailyData, rows: dailyData.rows.slice(-4) },
    fields: [
      [
        "symbols",
        "Record<string, string>",
        "Map token standards to tickers. The first token supplies the initial volume line.",
      ],
      [
        "rows",
        "DailyRow[]",
        "One row per UTC date and token. Match `tokenStandard` to a key in `symbols` and write `utcDay` as YYYY-MM-DD.",
      ],
      ["transactionCount", "string", "Number of transactions as an integer string."],
      [
        "volume",
        "string",
        "Total transferred in raw token units. Set the row’s `decimals` for display, otherwise it defaults to zero.",
      ],
    ],
    empty: "The chart is empty when there are no rows.",
    reading:
      "Read the interval with each value. The chart combines days when the bars would be too narrow.",
  },
  heatmap: {
    dataType: "HeatmapData",
    mount: "createChart(host, heatmapChart, data)",
    usage:
      "Use the calendar to find recurring busy days and quiet periods. Supply a zero for a day with no activity. Leave out the date if the count is unknown.",
    example: { ...activity, rows: activity.rows.slice(-3) },
    fields: [
      [
        "rows",
        "{ utcDay, value }[]",
        "Pair each UTC date in YYYY-MM-DD format with a nonnegative integer string. Use one entry per day.",
      ],
      ["unit", "string", "Name of the quantity counted each day."],
    ],
    empty:
      "An empty list shows the empty state. Missing dates between observations are marked as missing.",
    reading:
      "Use the arrow keys to move across weeks and days. Each reading includes the date and activity so colour is optional.",
  },
  treemap: {
    dataType: "TreeData",
    mount: 'createChart(host, treemapChart("QSR holders"), data)',
    usage:
      "Use area to compare shares within a hierarchy. Open a group to see its members as shares of that group. Return to the root to compare them against the whole.",
    example: {
      ...holders,
      root: { ...holders.root, children: holders.root.children?.slice(0, 2) },
    },
    fields: [
      token,
      symbol,
      decimals,
      ["root", "TreeNode", "Start with a unique `key`, a display `name` and a list of `children`."],
      [
        "children",
        "TreeNode[]",
        "Repeat the same structure for groups. Give each leaf an integer string `value`. A parent without a value sums its children.",
      ],
    ],
    empty: "A root with a value of zero shows the empty state.",
    reading: "Press Enter to open a group and Escape to move up one level.",
  },
  holders: {
    dataType: "HoldersData",
    mount: "mountHolders(host, data)",
    usage:
      "Group holders by rank to show how concentrated ownership is. Keep smaller accounts in a single group when you only have their combined balance.",
    example: sampleHolders,
    fields: groups,
    empty: "A combined balance of zero shows the empty state.",
    reading:
      "Tab to a group, then use the arrow keys to move between cells. Each cell has a name, balance and share.",
  },
  bubbles: {
    dataType: "BubbleData",
    mount: "mountBubbles(host, data)",
    usage:
      "Use bubble size to compare balances and links to see which accounts exchanged tokens. A link records a connection. It carries no amount or direction.",
    example: {
      ...sampleHolders,
      others: holderBubbles.others?.slice(0, 1),
      links: holderBubbles.links?.slice(0, 1),
    },
    fields: [
      ...groups,
      [
        "others",
        "Holder[]",
        "Optional individual accounts for the aggregate group. Its combined balance still counts toward the total.",
      ],
      [
        "links",
        "HolderLink[]",
        "Optional pairs of `from` and `to` addresses. Both addresses need a visible bubble.",
      ],
    ],
    empty: "Only positive balances produce bubbles. With none to draw, the map is empty.",
    reading: "Use Enter or Space to select a holder. The selection appears as text below the map.",
  },
  scatter: {
    dataType: "ScatterData",
    mount: "createChart(host, scatterChart, data)",
    usage:
      "Use one point per pillar to compare annual percentage rates with weight, delegator count or production. Keep unavailable rates separate from a measured zero.",
    example: { ...scatterData, pillars: scatterData.pillars.slice(0, 2) },
    fields: [
      decimals,
      [
        "pillars",
        "ScatterPillar[]",
        "Give each pillar a `name`, a raw `weight`, integer strings for `delegatorCount` and `momentumCount`, and a boolean `producing` flag.",
      ],
      [
        "delegateRate",
        "Rate",
        "Optional fraction with integer strings for `numerator` and nonzero `denominator`. A ratio of 1 to 10 displays as 10%.",
      ],
      ["ownerRate", "Rate", "Optional owner return in the same format."],
    ],
    empty:
      "An empty pillar list shows the empty state. A pillar without the chosen rate appears in the No APR row.",
    reading:
      "Read the pillar name and both coordinates together. Use the axis controls to compare a different measure.",
  },
  sparkline: {
    dataType: "SparkData[]",
    mount: "mountTokenRows(host, data)",
    usage:
      "Use a sparkline beside a token amount when the recent trend matters more than individual dates. Set a common vertical range to compare magnitudes across rows.",
    example: [{ ...spark, rows: spark.rows.slice(-3) }],
    fields: [
      ["name", "string", "Token name shown beside the plot."],
      ["tokenStandard", "string", "Token identifier for the row."],
      ["tone", "Tone", "Colour of the marks, such as `znn` or `qsr`."],
      decimals,
      [
        "rows",
        "{ utcDay, volume }[]",
        "List days in order as YYYY-MM-DD. Use raw integer strings for volume and `null` for a gap.",
      ],
    ],
    empty: "A row with no recorded volumes shows the empty state.",
    reading:
      "Keep the token name and numeric volume beside the trend. Each interactive plot can be read separately.",
  },
  waterfall: {
    dataType: "SupplyData",
    mount: "createChart(host, waterfallChart, data)",
    usage:
      "Start with the opening supply. Add mints and subtract burns in order, then show the closing supply. Use a subtotal to mark the end of a reporting period.",
    example: { ...supply, steps: [...supply.steps.slice(0, 3), supply.steps.at(-1)] },
    fields: [
      token,
      symbol,
      decimals,
      [
        "steps",
        "SupplyStep[]",
        "Give each step a stable `key`, a `label` and a `type` of initial, gain, loss, subtotal or total.",
      ],
      [
        "amount",
        "string",
        "Supply positive raw amounts for gains and losses. Omit the amount on a subtotal or total to use the running balance. An explicit amount resets it.",
      ],
    ],
    empty: "An empty step list shows the empty state.",
    reading: "Use the signed value to distinguish gains from losses without relying on colour.",
  },
  sankey: {
    dataType: "FlowData",
    mount: "createChart(host, sankeyChart, data)",
    usage:
      "Use a flow diagram to trace one token through a series of transfers. Keep links moving from source to destination and balance incoming and outgoing amounts at each intermediate node.",
    example: {
      ...flows,
      nodes: ["Ethereum", "Bridge", "Wallets"],
      links: [
        { source: 0, target: 1, value: "500000000" },
        { source: 1, target: 2, value: "500000000" },
      ],
    },
    fields: [
      token,
      symbol,
      decimals,
      ["nodes", "string[]", "Names of the sources, intermediate stops and destinations."],
      [
        "links",
        "FlowLink[]",
        "Use zero-based node indices for `source` and `target`. Set `value` to a positive raw amount as an integer string. Avoid cycles.",
      ],
    ],
    empty: "The diagram is empty when there are no links.",
    reading:
      "Read the names and transferred amounts together to follow a flow without comparing band widths.",
  },
  countries: {
    dataType: "MapData",
    mount: 'mountMap(host, "countries", data)',
    usage:
      "Use country totals to compare network coverage. Supply each city separately. The map adds node counts and software versions for cities in the same country.",
    example: samplePlaces,
    fields: places,
    empty: "An empty place list shows the empty state.",
    reading:
      "Open the table below the map for exact counts, including countries too small to draw.",
  },
  cities: {
    dataType: "MapData",
    mount: 'mountMap(host, "cities", data)',
    usage:
      "Use city markers to see whether a country’s nodes are spread out or concentrated in one place. Zoom in to separate nearby markers.",
    example: samplePlaces,
    fields: places,
    empty: "An empty place list shows the empty state.",
    reading:
      "Open the table for city names, node counts and software versions without navigating the map.",
  },
  liquid: {
    dataType: "LiquidData",
    mount: "createChart(host, liquidLineChart, data)",
    usage:
      "Use the line to compare daily counts across tokens. Give every series the same dates in the same order. The first series supplies the labels for all lines.",
    example: {
      run: 0,
      series: [
        {
          key: "znn",
          label: "ZNN",
          tone: "znn",
          rows: dailyData.rows
            .filter((row) => dailyData.symbols[row.tokenStandard] === "ZNN")
            .slice(-3)
            .map((row) => ({ utcDay: row.utcDay, count: row.transactionCount })),
        },
      ],
    },
    fields: [
      [
        "series",
        "LiquidSeries[]",
        "Give each series a unique `key`, a display `label`, a `tone` and daily `rows`.",
      ],
      [
        "rows",
        "{ utcDay, count }[]",
        "Pair each YYYY-MM-DD date with an account block count as an integer string.",
      ],
      ["run", "number", "Increment this number to replay the entrance animation."],
    ],
    empty: "The chart is empty when every series has no rows.",
    reading: "Open the data table to compare counts by date. Reduced motion keeps the plot still.",
  },
};

const descriptions: Record<string, string> = {
  range: "Time window ending on the latest day.",
  rangePlacement: "Position of the range control.",
  curve: "How the line joins consecutive points.",
  glow: "Adds a glow to the line.",
  area: "Fades the series colour beneath the line.",
  endDot: "Marks the final point on the line.",
  includeZero: "Extends the automatic vertical scale to include zero.",
  gaps: "Removes two stretches of daily observations from the sample.",
  connectGaps: "Joins points across missing days.",
  statsView: "Places summary values below the plot, in the header or over the plot.",
  legendView: "Shows the key in a popover or below the plot.",
  state: "Shows the data, a loading indicator, an empty message or an error.",
  shape: "Draws rounded bars or raised prisms.",
  valueLabels: "Shows amounts on the chart.",
  axis: "Shows the vertical scale.",
  maxBarSize: "Maximum bar thickness in pixels.",
  radius: "Corner radius in pixels.",
  tone: "Colour family for the marks.",
  interactive: "Enables pointer and keyboard readings.",
  legend: "Shows the key for reading the marks.",
  gap: "Space between marks in pixels.",
  bucket: "Groups the sample counts into one-hour or two-hour totals.",
  labelEvery: "Interval between time labels.",
  perspective: "Shows the ring flat or at an angle.",
  segments: "Number of divisions around the ring. Zero draws a continuous arc.",
  thickness: "Width of the ring in pixels.",
  cap: "Shape of the arc ends in the flat view.",
  centre: "Displays the percentage or the token amount.",
  size: "Diameter in pixels.",
  barMode: "Stacks counts, groups them by token or shows a single total.",
  volumeToken: "Token standard for the volume line.",
  barGap: "Space between grouped bars in pixels.",
  stackGap: "Space between stacked segments in pixels.",
  weekStartDay: "First day of the week. Zero starts on Sunday and one starts on Monday.",
  scale: "Assigns levels by equal intervals, quantiles or thresholds of 1, 150, 300 and 450.",
  levelColors: "Uses the token palette or a sample array of five colours.",
  separators: "Adds space between months or quarters.",
  narrow:
    "Keeps recent weeks, enables scrolling or sums days into weekly cells when space runs out.",
  sort: "Places larger shares first.",
  depth: "Number of levels shown together.",
  colorBy: "Varies tile colour by rank or group, or uses a single colour.",
  otherBelow:
    "Combines small siblings below this fraction of their parent into Other. Zero keeps them separate.",
  labels: "Controls which labels appear on the plot.",
  truncate: "Characters to keep at each end of an address. Zero keeps the full address.",
  groupGap: "Space between groups in pixels.",
  groupPadding: "Inset within a group in pixels.",
  foldAfter:
    "Keeps this many individual holders per group before combining two or more remaining holders. Zero shows everyone.",
  height: "Plot height in pixels.",
  links: "Draws transfer lines between visible holders.",
  others: "Includes individual accounts from the aggregate group in the sample.",
  x: "Measure on the horizontal axis.",
  y: "Annual percentage rate on the vertical axis.",
  color: "Distinguishes producing pillars by colour or uses one colour.",
  dim: "Opacity of other points during a reading.",
  jitter: "Offsets nearby points to reduce overlap.",
  variant: "Draws a line, a filled area or bars.",
  yDomain: "Uses the automatic range or fixes the scale from 0 to 500,000.",
  width: "Plot width in pixels. A null value fills the available space.",
  padding: "Inset around the marks in pixels.",
  baseline: "Fits the scale to the running balance or starts it at zero.",
  connectors: "Joins each step to the next at the running balance.",
  gainTone: "Colour of increases in supply.",
  nodeWidth: "Width of each node in pixels.",
  nodePadding: "Vertical space between nodes in pixels.",
  gradient: "Blends colours along each link.",
  nodeLabels: "Shows the name of each node.",
  highlight: "Emphasises the full path or only adjacent connections.",
  shading: "Shades countries by node count behind the city markers.",
  effect: "Assembles the line from droplets or draws it with a moving trail.",
  density: "Base number of droplets, adjusted for plot width.",
  spread: "Distance droplets travel during the reveal.",
  merge: "Controls how close droplets must be to join. Zero keeps them separate.",
  change: "Animation used when the values change.",
  halo: "Adds light around moving droplets.",
  reveal: "Animates the line as it first appears.",
  focusSegment: "Emphasises the line near the current reading.",
};
const specific: Record<string, Record<string, string>> = {
  table: { interactive: "Enables pointer and keyboard readings for the epoch strips." },
  scatter: { size: "Uses a fixed point size or scales points by delegator count." },
  liquid: {
    size: "Base size of the moving droplets.",
    gradient: "Colours the stroke throughout or fades both ends.",
    endDot: "Marks the last point when the ends do not fade.",
  },
  sankey: { valueLabels: "Adds the amount to each node label." },
  epochs: { radius: "Corner radius in pixels for rounded bars." },
};
export function optionRow(id: string, control: Control) {
  const { key, options, initial } = control;
  const description = specific[id]?.[key] ?? descriptions[key];
  if (!description) throw new Error(`Missing description for ${id}.${key}`);
  const type =
    key === "yDomain"
      ? "[number, number] | undefined"
      : key === "levelColors"
        ? "string[] | undefined"
        : key === "width"
          ? "number | null"
          : !options
            ? "boolean"
            : options.every(([value]) => Number.isFinite(Number(value)))
              ? "number"
              : key === "volumeToken"
                ? "string"
                : options.map(([value]) => JSON.stringify(value)).join(" | ");
  return {
    name: key,
    type,
    description,
    default:
      key === "volumeToken"
        ? options?.find(([value]) => value === initial)?.[1]
        : key === "levelColors" || key === "yDomain"
          ? "undefined"
          : String(initial),
    control,
  };
}
