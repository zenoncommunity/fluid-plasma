import type {
  FpBalanceSeries,
  FpBarRow,
  FpDailyRow,
  FpFlowLink,
  FpHeatmapRow,
  FpHolder,
  FpHolderGroup,
  FpHolderLink,
  FpPillarRow,
  FpScatterPillar,
  FpShareRingData,
  FpSparkPoint,
  FpSupplyStep,
  FpTreeNode,
} from "@znn/fp";
import { pillarNames } from "../pillars.ts";
import { QSR, ZNN, type Tone } from "./amount.ts";
import { DAY, isoDay } from "./dates.ts";

interface BarsData {
  rows: FpBarRow[];
  unit: string;
  decimals: number;
}
interface TokenData {
  symbol: string;
  tokenStandard: string;
  decimals: number;
}
interface TreeData extends TokenData {
  root: FpTreeNode;
}
interface HoldersData {
  symbol: string;
  decimals: number;
  groups: FpHolderGroup[];
}
interface BubbleData extends HoldersData {
  others: FpHolder[];
  links: FpHolderLink[];
}
interface SparkData {
  name: string;
  tokenStandard: string;
  tone: Tone;
  decimals: number;
  rows: FpSparkPoint[];
}

export const SAMPLE_END = Date.UTC(2026, 11, 26);
const DECIMALS = 8;

const units = (value: number): string => String(BigInt(Math.round(value * 100)) * 1_000_000n);

function noise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

const lastDays = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => isoDay(SAMPLE_END - (count - 1 - i) * DAY));

function history(seed: number, from: number, to: number): { utcDay: string; balance: string }[] {
  const random = noise(seed);
  const days = lastDays(420);
  let drift = 0;
  return days.map((utcDay, i) => {
    const at = i / (days.length - 1);
    drift = i % 9 ? drift : (random() - 0.5) * (to - from) * 0.09;
    const value = i === days.length - 1 ? to : from + (to - from) * at + drift;
    return { utcDay, balance: units(value) };
  });
}

export const balanceData: { series: FpBalanceSeries[] } = {
  series: [
    { tokenStandard: ZNN, symbol: "ZNN", decimals: DECIMALS, rows: history(5, 620, 1250) },
    { tokenStandard: QSR, symbol: "QSR", decimals: DECIMALS, rows: history(9, 7800, 18400) },
  ],
};

export const epochData: BarsData = {
  unit: "momentums",
  decimals: 0,
  rows: [161, 163, 158, 165, 164, 160, 163, 162].map((value, i) => ({
    key: String(1852 + i),
    label: String(1852 + i),
    title: `Epoch ${1852 + i}`,
    value: String(value),
  })),
};

export const hourlyCounts: number[] = [
  4, 6, 17, 21, 9, 7, 18, 22, 30, 33, 28, 24, 11, 9, 8, 12, 14, 16, 7, 9, 13, 17, 10, 6,
];

export function hourlyData(counts: readonly number[], bucket: number): BarsData {
  const length = Math.ceil(counts.length / bucket);
  return {
    unit: "account blocks",
    decimals: 0,
    rows: Array.from({ length }, (_, i) => {
      const value = counts.slice(i * bucket, (i + 1) * bucket).reduce((sum, c) => sum + c, 0);
      const ago = counts.length - (i + 1) * bucket;
      return {
        key: `h${i * bucket}`,
        label: ago <= 0 ? "now" : `${ago}h ago`,
        title: ago <= 0 ? `Last ${bucket}h` : `${ago + bucket}h to ${ago}h ago`,
        value: String(value),
      };
    }),
  };
}

const stoppedNames = ["Toker", "Nomverse"];
const isProducing = (name: string) => !stoppedNames.includes(name);
const tableNames = [...pillarNames.slice(0, 8), ...stoppedNames];

export const pillarRows: FpPillarRow[] = tableNames.map((name, p) => {
  const random = noise(101 + p);
  return {
    name,
    weight: units(412_000 * 0.82 ** p),
    epochs: Array.from({ length: 8 }, (_, i) => {
      const stopped = name === "Toker" && i > 4;
      const unseen = name === "Nomverse" && i < 2;
      return {
        epoch: 1852 + i,
        producedMomentums: unseen ? null : stopped ? "0" : String(148 + Math.round(random() * 17)),
        expectedMomentums: unseen ? null : "165",
      };
    }),
  };
});

export const rings: FpShareRingData[] = [
  {
    tokenStandard: ZNN,
    symbol: "ZNN",
    decimals: DECIMALS,
    part: units(512_340.5),
    total: units(5_480_000),
    partLabel: "Staked",
    restLabel: "Not staked",
  },
  {
    tokenStandard: QSR,
    symbol: "QSR",
    decimals: DECIMALS,
    part: units(148_200),
    total: units(21_900_000),
    partLabel: "Fused",
    restLabel: "Not fused",
  },
];

export const dailyData: { rows: FpDailyRow[]; symbols: Record<string, string> } = (() => {
  const random = noise(19);
  const rows: FpDailyRow[] = lastDays(365).flatMap((utcDay, i) => {
    const wave = Math.sin(i / 9) * 0.22 + 1;
    const count = (base: number): string => String(Math.round((base + random() * base) * wave));
    return [
      {
        utcDay,
        tokenStandard: ZNN,
        transactionCount: count(96),
        volume: units((14_000 + random() * 21_000) * wave),
        decimals: DECIMALS,
      },
      {
        utcDay,
        tokenStandard: QSR,
        transactionCount: count(52),
        volume: units((90_000 + random() * 160_000) * wave),
        decimals: DECIMALS,
      },
      { utcDay, tokenStandard: "", transactionCount: count(44), volume: "0" },
    ];
  });
  return { rows, symbols: { [ZNN]: "ZNN", [QSR]: "QSR", "": "Contract call" } };
})();

export const activity: { rows: FpHeatmapRow[]; unit: string } = (() => {
  const random = noise(31);
  return {
    unit: "account blocks",
    rows: lastDays(364).flatMap((utcDay, i) => {
      if ((i >= 250 && i < 256) || i === 330) return [];
      const weekend = new Date(utcDay).getUTCDay() % 6 === 0 ? 0.55 : 1;
      const growth = 0.6 + (i / 364) * 0.8;
      const quiet = random() < 0.03 || i === 345;
      const value = quiet ? 0 : Math.round((60 + random() * 420) * weekend * growth);
      return [{ utcDay, value: String(value) }];
    }),
  };
})();

const address = (seed: number): string => {
  const random = noise(seed * 977 + 13);
  const letters = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
  const tail = Array.from({ length: 37 }, () => letters[Math.floor(random() * letters.length)]);
  return `z1q${tail.join("")}`;
};

export const holders: TreeData = {
  symbol: "QSR",
  decimals: DECIMALS,
  tokenStandard: QSR,
  root: {
    key: "holders",
    name: "All holders",
    children: Array.from({ length: 36 }, (_, i) => ({
      key: address(i + 1),
      name: address(i + 1),
      value: units(1_850_000 / (i + 1) ** 1.15),
    })),
  },
};

export const pillarWeights: TreeData = (() => {
  const pillar = (name: string, value: number) => ({
    key: name,
    name,
    value: units(value),
  });
  return {
    symbol: "ZNN",
    decimals: DECIMALS,
    tokenStandard: ZNN,
    root: {
      key: "weight",
      name: "All pillars",
      children: [
        {
          key: "producing",
          name: "Producing",
          children: pillarNames
            .filter(isProducing)
            .map((name, i) => pillar(name, 610_000 / (((i * 7) % 18) + 2) ** 0.9)),
        },
        {
          key: "idle",
          name: "Stopped",
          children: stoppedNames.map((name, i) => pillar(name, 190_000 / (((i * 3) % 7) + 2))),
        },
      ],
    },
  };
})();

export const scatterData: { pillars: FpScatterPillar[]; decimals: number } = (() => {
  const random = noise(7);
  const pillars: FpScatterPillar[] = pillarNames.map((name, i) => {
    const weight = Math.round((8 + random() ** 1.6 * 300) * 1000);
    const producing = isProducing(name);
    const rate = 4.2 + 260_000 / (weight + 40_000) + (random() - 0.5) * 2.4;
    const computable = producing && i !== 12;
    const fraction = (value: number) => ({
      numerator: String(Math.round(value * 100)),
      denominator: "10000",
    });
    return {
      name,
      weight: units(weight),
      delegatorCount: String(Math.round(10 + random() ** 2 * 700)),
      momentumCount: String(Math.round((producing ? 40_000 : 900) + random() * 90_000)),
      producing,
      ...(computable
        ? { delegateRate: fraction(rate), ownerRate: fraction(rate * 1.6 + random()) }
        : {}),
    };
  });
  return { pillars, decimals: DECIMALS };
})();

export const sparkRows: SparkData[] = [
  { name: "ZNN", tokenStandard: ZNN, tone: "znn" as const, seed: 3, base: 24_000, drift: 420 },
  { name: "QSR", tokenStandard: QSR, tone: "qsr" as const, seed: 11, base: 180_000, drift: 900 },
  {
    name: "TKA",
    tokenStandard: "zts1sampletokenaxxxxxxxxxxx",
    tone: "alt1" as const,
    seed: 23,
    base: 9000,
    drift: -140,
  },
  {
    name: "TKB",
    tokenStandard: "zts1sampletokenbxxxxxxxxxxx",
    tone: "alt2" as const,
    seed: 41,
    base: 800,
    drift: 6,
  },
].map(({ name, tokenStandard, tone, seed, base, drift }) => {
  const random = noise(seed);
  let value = base;
  const rows = lastDays(30).map((utcDay, i) => {
    value = Math.max(base * 0.1, value + drift + (random() - 0.5) * base * 0.22);
    const missing = name === "TKB" && i >= 11 && i < 14;
    return { utcDay, volume: missing ? null : units(value) };
  });
  return { name, tokenStandard, tone, decimals: DECIMALS, rows };
});

export const supply: TokenData & { steps: FpSupplyStep[] } = (() => {
  const months = [
    { name: "Sep", gain: 41_200, loss: 18_900 },
    { name: "Oct", gain: 38_400, loss: 52_100 },
    { name: "Nov", gain: 57_800, loss: 21_300 },
    { name: "Dec", gain: 44_100, loss: 30_600 },
  ];
  return {
    symbol: "QSR",
    tokenStandard: QSR,
    decimals: DECIMALS,
    steps: [
      { key: "initial", label: "Start", type: "initial" as const, amount: units(1_710_000) },
      ...months.flatMap(({ name, gain, loss }, i) => [
        { key: `${name}-mint`, label: `${name} mint`, type: "gain" as const, amount: units(gain) },
        { key: `${name}-burn`, label: `${name} burn`, type: "loss" as const, amount: units(loss) },
        ...(i === 1 ? [{ key: "mid", label: "Oct end", type: "subtotal" as const }] : []),
      ]),
      { key: "total", label: "Supply", type: "total" as const },
    ],
  };
})();

export const flows: TokenData & { nodes: string[]; links: FpFlowLink[] } = {
  symbol: "ZNN",
  tokenStandard: ZNN,
  decimals: DECIMALS,
  nodes: [
    "Ethereum",
    "BNB Chain",
    "Bitcoin",
    "Bridge",
    "Wallets",
    "Staking",
    "Liquidity",
    "Delegation",
  ],
  links: [
    { source: 0, target: 3, value: units(5200) },
    { source: 1, target: 3, value: units(2400) },
    { source: 2, target: 3, value: units(1300) },
    { source: 3, target: 4, value: units(3800) },
    { source: 3, target: 5, value: units(2300) },
    { source: 3, target: 6, value: units(1600) },
    { source: 3, target: 7, value: units(1200) },
  ],
};

export const whoHolds: HoldersData = (() => {
  const spread = units(5_325_312);
  const weights = Array.from({ length: 90 }, (_, i) => BigInt(Math.round(1e9 / (i + 12))));
  const weight = weights.reduce((sum, value) => sum + value, 0n);
  const balances = weights.map(
    (value) => ((BigInt(spread) * value) / weight / 1_000_000n) * 1_000_000n,
  );
  balances[0] += BigInt(spread) - balances.reduce((sum, value) => sum + value, 0n);
  const top = [
    959_665, 750_258.8, 675_371.6, 549_172.8, 432_681.6, 381_370, 305_096, 269_039.2, 249_624,
    226_049,
  ];
  return {
    symbol: "ZNN",
    decimals: DECIMALS,
    groups: [
      {
        key: "top",
        name: "Top 10 holders",
        holders: top.map((value, i) => ({ address: address(i + 101), balance: units(value) })),
      },
      {
        key: "next",
        name: "Holders 11 to 100",
        holders: balances.map((balance, i) => ({
          address: address(i + 111),
          balance: String(balance),
        })),
      },
      { key: "rest", name: "Everyone else", balance: units(3_744_360), count: 4712 },
    ],
  };
})();

export const holderBubbles: BubbleData = (() => {
  const others = Array.from({ length: 80 }, (_, i) => ({
    address: address(i + 301),
    balance: units(Math.round(190_000 / (i + 9))),
  }));
  const [top, next] = whoHolds.groups.map((group) => ("holders" in group ? group.holders : []));
  const pairs = [
    [top[0], top[1]],
    [top[0], top[3]],
    [top[0], top[4]],
    [top[0], next[2]],
    [top[0], next[9]],
    [top[2], next[20]],
    [top[5], top[7]],
    [next[4], others[3]],
    [next[30], next[31]],
  ];
  return {
    ...whoHolds,
    others,
    links: pairs.map(([from, to]) => ({ from: from.address, to: to.address })),
  };
})();
