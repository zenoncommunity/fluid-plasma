export type ModePair = readonly [light: string, dark: string];

export interface TokenEntry {
  readonly name: string;
  readonly pair: ModePair;
}

export interface ThemePlasmaSummary {
  readonly tokens: number;
  readonly themed: number;
  readonly cascadeSplit: number;
  readonly bandOverrides: number;
  readonly lockedPairs: number;
  readonly contrastPairs: number;
}

const silicaRamp: readonly ModePair[] = [
  ["#FFFFFF", "#030303"],
  ["#FBFBFB", "#0B0B0B"],
  ["#F5F5F5", "#0F0F0F"],
  ["#E9E9E9", "#1D1D1D"],
  ["#E5E5E5", "#262626"],
  ["#D4D4D4", "#333333"],
  ["#A1A1A1", "#525252"],
  ["#737373", "#636363"],
  ["#636363", "#737373"],
  ["#525252", "#A1A1A1"],
  ["#262626", "#D4D4D4"],
  ["#0A0A0A", "#F5F5F5"],
];

const zenRamp = [
  "#F1FFED",
  "#E6F8E1",
  "#DBF1D5",
  "#BBEDAD",
  "#73EB48",
  "#67D73F",
  "#59BE33",
  "#48A326",
  "#378516",
  "#256706",
  "#134600",
  "#032400",
];

const quasarRamp = [
  "#F7FAFF",
  "#E8F2FE",
  "#D4E6FE",
  "#AFD1FD",
  "#4C9CFF",
  "#1F8AFF",
  "#0079EA",
  "#006BD0",
  "#005EB9",
  "#094D95",
  "#0A396D",
  "#062142",
];

const plasmaRamp = [
  "#FFF8FC",
  "#FEEAF6",
  "#FED8EF",
  "#FDB3E3",
  "#F24BC6",
  "#EE00BE",
  "#D300A9",
  "#BB0095",
  "#A60084",
  "#870D6B",
  "#630E4E",
  "#3C082F",
];

const redRamp = [
  "#FFF8F8",
  "#FEECEA",
  "#FEDBD8",
  "#FDBBB4",
  "#F8615D",
  "#FF2334",
  "#E70026",
  "#CD0021",
  "#B6001C",
  "#940E19",
  "#6D0F13",
  "#42090A",
];

const amberRamp = [
  "#FFF9F0",
  "#FEEFD6",
  "#FEE0B4",
  "#FDC680",
  "#FAA038",
  "#E88600",
  "#C76D00",
  "#AC5A00",
  "#924B00",
  "#773D08",
  "#582C09",
  "#351906",
];

function modeInvariantRamp(name: string, values: readonly string[]): readonly TokenEntry[] {
  return values.map((value, index): TokenEntry => ({
    name: `--fp-${name}-${index + 1}`,
    pair: [value, value],
  }));
}

const silicaTokens: readonly TokenEntry[] = silicaRamp.map((pair, index): TokenEntry => ({
  name: `--fp-silica-${index + 1}`,
  pair,
}));
const orbitTokens: readonly TokenEntry[] = [
  { name: "--fp-orbit--1", pair: ["#F3F3F3", "#0B0B0B"] },
  { name: "--fp-orbit-0", pair: ["#FBFBFB", "#030303"] },
  { name: "--fp-orbit-1", pair: ["#FFFFFF", "#0F0F0F"] },
  { name: "--fp-orbit-2", pair: ["#FFFFFF", "#171717"] },
  { name: "--fp-orbit-3", pair: ["#FFFFFF", "#262626"] },
];
const textTokens: readonly TokenEntry[] = [
  { name: "--fp-text-default", pair: ["#171717", "#F5F5F5"] },
  { name: "--fp-text-strong", pair: ["#0A0A0A", "#FAFAFA"] },
  { name: "--fp-text-muted", pair: ["#636363", "#A1A1A1"] },
  { name: "--fp-text-inactive", pair: ["#6E6E6E", "#8A8A8A"] },
  { name: "--fp-text-placeholder", pair: ["#6E6E6E", "#8A8A8A"] },
  { name: "--fp-text-inverse", pair: ["#FFFFFF", "#0A0A0A"] },
];
const borderTokens: readonly TokenEntry[] = [
  { name: "--fp-border-subtle", pair: ["#E9E9E9", "#262626"] },
  { name: "--fp-border-default", pair: ["#D4D4D4", "#333333"] },
  { name: "--fp-border-strong", pair: ["#8A8A8A", "#6E6E6E"] },
];
const accentTokens: readonly TokenEntry[] = [
  { name: "--fp-accent", pair: ["#256706", "#73EB48"] },
  { name: "--fp-accent-strong", pair: ["#134600", "#BBEDAD"] },
  { name: "--fp-accent-brand", pair: ["#73EB48", "#73EB48"] },
  { name: "--fp-accent-tint", pair: ["#E6F8E1", "#032400"] },
  { name: "--fp-focus-ring", pair: ["#256706", "#73EB48"] },
];
const secondaryAccentTokens: readonly TokenEntry[] = [
  { name: "--fp-accent-secondary", pair: ["#005EB9", "#4C9CFF"] },
  { name: "--fp-accent-secondary-brand", pair: ["#4C9CFF", "#4C9CFF"] },
  { name: "--fp-accent-secondary-tint", pair: ["#E8F2FE", "#062142"] },
];
const tertiaryAccentTokens: readonly TokenEntry[] = [
  { name: "--fp-accent-tertiary", pair: ["#A60084", "#F24BC6"] },
  { name: "--fp-accent-tertiary-brand", pair: ["#F24BC6", "#F24BC6"] },
  { name: "--fp-accent-tertiary-tint", pair: ["#FEEAF6", "#3C082F"] },
];
const inkTokens: readonly TokenEntry[] = [
  { name: "--fp-ink", pair: ["#0D0D0D", "#0D0D0D"] },
  { name: "--fp-ink-hover", pair: ["#1C1C1C", "#1C1C1C"] },
  { name: "--fp-ink-raised", pair: ["#343434", "#343434"] },
  { name: "--fp-ink-line", pair: ["#262626", "#262626"] },
  { name: "--fp-ink-rim", pair: ["#BFBFBF", "#BFBFBF"] },
  { name: "--fp-ink-text", pair: ["#8A8A8A", "#8A8A8A"] },
  { name: "--fp-ink-text-raised", pair: ["#A1A1A1", "#A1A1A1"] },
  { name: "--fp-ink-text-strong", pair: ["#F4F4F4", "#F4F4F4"] },
  { name: "--fp-white", pair: ["#FFFFFF", "#FFFFFF"] },
  { name: "--fp-ink-error", pair: ["#F8615D", "#F8615D"] },
  { name: "--fp-ink-success", pair: ["#73EB48", "#73EB48"] },
  { name: "--fp-ink-warning", pair: ["#FAA038", "#FAA038"] },
  { name: "--fp-ink-info", pair: ["#AFD1FD", "#AFD1FD"] },
];
const statusTokens: readonly TokenEntry[] = [
  { name: "--fp-status-info", pair: ["#094D95", "#AFD1FD"] },
  { name: "--fp-status-info-tint", pair: ["#E8F2FE", "#172434"] },
  { name: "--fp-status-info-on-tint", pair: ["#094D95", "#AFD1FD"] },
  { name: "--fp-status-success", pair: ["#256706", "#73EB48"] },
  { name: "--fp-status-success-tint", pair: ["#E6F8E1", "#032400"] },
  { name: "--fp-status-success-on-tint", pair: ["#256706", "#73EB48"] },
  { name: "--fp-status-warning", pair: ["#924B00", "#FAA038"] },
  { name: "--fp-status-warning-tint", pair: ["#FEEFD6", "#351906"] },
  { name: "--fp-status-warning-on-tint", pair: ["#924B00", "#FAA038"] },
  { name: "--fp-status-error", pair: ["#B6001C", "#F8615D"] },
  { name: "--fp-status-error-tint", pair: ["#FEECEA", "#42090A"] },
  { name: "--fp-status-error-on-tint", pair: ["#B6001C", "#F8615D"] },
];
const haloTokens: readonly TokenEntry[] = [
  { name: "--fp-focus-edge", pair: ["#48A326", "rgb(115 235 72 / 0.65)"] },
  { name: "--fp-error-edge", pair: ["#FF2334", "rgb(248 97 93 / 0.65)"] },
];
const buttonTokens: readonly TokenEntry[] = [
  { name: "--fp-button-ink", pair: ["var(--fp-ink)", "var(--fp-ink)"] },
  { name: "--fp-button-ink-text", pair: ["var(--fp-ink-text)", "var(--fp-ink-text)"] },
  { name: "--fp-button-rim", pair: ["var(--fp-ink-rim)", "var(--fp-ink-rim)"] },
  { name: "--fp-button-accent-from", pair: ["var(--fp-accent-brand)", "var(--fp-accent-brand)"] },
  { name: "--fp-button-accent-to", pair: ["var(--fp-accent-brand)", "var(--fp-accent-brand)"] },
  { name: "--fp-button-on-accent", pair: ["#000000", "#000000"] },
  { name: "--fp-button-note", pair: ["#E6F8E1", "#E6F8E1"] },
  { name: "--fp-button-on-note", pair: ["#256706", "#256706"] },
  {
    name: "--fp-button-disabled",
    pair: [
      "color-mix(in srgb, var(--fp-text-default) 8%, transparent)",
      "color-mix(in srgb, var(--fp-text-default) 8%, transparent)",
    ],
  },
];
const shadowTokens: readonly TokenEntry[] = [
  { name: "--fp-shadow-0", pair: ["none", "none"] },
  { name: "--fp-shadow-1", pair: ["0 1px 2px #12121010", "0 1px 2px #00000066"] },
  {
    name: "--fp-shadow-2",
    pair: ["0 4px 12px -2px #12121014, 0 1px 3px #1212100A", "0 4px 12px -2px #00000080"],
  },
  {
    name: "--fp-shadow-3",
    pair: ["0 16px 40px -8px #12121024, 0 2px 8px #12121014", "0 16px 40px -8px #000000B3"],
  },
];
const radiusTokens: readonly TokenEntry[] = [
  { name: "--fp-radius-none", pair: ["0", "0"] },
  { name: "--fp-radius-s", pair: ["8px", "8px"] },
  { name: "--fp-radius-m", pair: ["16px", "16px"] },
  { name: "--fp-radius-l", pair: ["24px", "24px"] },
  { name: "--fp-radius-xl", pair: ["32px", "32px"] },
  { name: "--fp-radius-pill", pair: ["999px", "999px"] },
  { name: "--fp-corner-shape", pair: ["superellipse(1.32)", "superellipse(1.32)"] },
];
const motionTokens: readonly TokenEntry[] = [
  { name: "--fp-motion-fast", pair: ["120ms", "120ms"] },
  { name: "--fp-motion-base", pair: ["200ms", "200ms"] },
  { name: "--fp-motion-slow", pair: ["320ms", "320ms"] },
  {
    name: "--fp-motion-ease-out",
    pair: ["cubic-bezier(0, 0, 0.2, 1)", "cubic-bezier(0, 0, 0.2, 1)"],
  },
  {
    name: "--fp-motion-ease-snap",
    pair: ["cubic-bezier(0.23, 1, 0.32, 1)", "cubic-bezier(0.23, 1, 0.32, 1)"],
  },
  {
    name: "--fp-motion-ease-in-out",
    pair: ["cubic-bezier(0.4, 0, 0.2, 1)", "cubic-bezier(0.4, 0, 0.2, 1)"],
  },
];

interface TokenGroup {
  readonly comment: string;
  readonly tokens: readonly TokenEntry[];
  readonly draft?: boolean;
}

const tokenGroups: readonly TokenGroup[] = [
  { comment: "Silica - Kumo neutral ramp", tokens: silicaTokens },
  { comment: "Orbit - opaque surfaces; orbit-0 is the page bed", tokens: orbitTokens },
  { comment: "Text roles", tokens: textTokens },
  { comment: "Borders", tokens: borderTokens },
  { comment: "Accent - Zen green (ZNN), the brand accent", tokens: accentTokens },
  { comment: "Zen green ramp", tokens: modeInvariantRamp("zen", zenRamp) },
  { comment: "Second accent - Quasar blue (QSR)", tokens: secondaryAccentTokens },
  { comment: "Quasar blue ramp", tokens: modeInvariantRamp("quasar", quasarRamp) },
  { comment: "Third accent - Plasma pink", tokens: tertiaryAccentTokens },
  { comment: "Plasma pink ramp", tokens: modeInvariantRamp("plasma", plasmaRamp) },
  { comment: "Ink - dark component bodies, the same in both modes", tokens: inkTokens },
  { comment: "Red ramp", tokens: modeInvariantRamp("red", redRamp) },
  { comment: "Amber ramp", tokens: modeInvariantRamp("amber", amberRamp) },
  { comment: "Status - Quasar, Zen, amber and red steps", tokens: statusTokens },
  { comment: "Halo edges on ink and accent bodies", tokens: haloTokens },
  { comment: "Button roles", tokens: buttonTokens },
  {
    comment: "Shadows (light; DRAFT) - dark values in the cascade lanes below",
    tokens: shadowTokens,
    draft: true,
  },
  {
    comment:
      "Radius - s controls, m containers, l large surfaces, xl cards and panels, pill round; corner-shape sets the curve",
    tokens: radiusTokens,
    draft: true,
  },
  {
    comment: "Motion - ease-out entrances, ease-in-out moves",
    tokens: motionTokens,
    draft: true,
  },
];

const bandATokens: readonly TokenEntry[] = tokenGroups.flatMap((group) => group.tokens);

const bandBOverrides: readonly TokenEntry[] = [
  { name: "--fp-orbit-0", pair: ["#D4D4D4", "#262626"] },
  { name: "--fp-text-muted", pair: ["#262626", "#A1A1A1"] },
  { name: "--fp-text-inactive", pair: ["#525252", "#8A8A8A"] },
  { name: "--fp-text-placeholder", pair: ["#525252", "#8A8A8A"] },
  { name: "--fp-accent", pair: ["#134600", "#73EB48"] },
];

const cascadeSplitShadows = ["--fp-shadow-1", "--fp-shadow-2", "--fp-shadow-3"] as const;

const lockedBandA: Readonly<Record<string, ModePair>> = {
  "--fp-silica-1": ["#FFFFFF", "#030303"],
  "--fp-silica-2": ["#FBFBFB", "#0B0B0B"],
  "--fp-silica-3": ["#F5F5F5", "#0F0F0F"],
  "--fp-silica-4": ["#E9E9E9", "#1D1D1D"],
  "--fp-silica-5": ["#E5E5E5", "#262626"],
  "--fp-silica-6": ["#D4D4D4", "#333333"],
  "--fp-silica-7": ["#A1A1A1", "#525252"],
  "--fp-silica-8": ["#737373", "#636363"],
  "--fp-silica-9": ["#636363", "#737373"],
  "--fp-silica-10": ["#525252", "#A1A1A1"],
  "--fp-silica-11": ["#262626", "#D4D4D4"],
  "--fp-silica-12": ["#0A0A0A", "#F5F5F5"],
  "--fp-orbit--1": ["#F3F3F3", "#0B0B0B"],
  "--fp-orbit-0": ["#FBFBFB", "#030303"],
  "--fp-orbit-1": ["#FFFFFF", "#0F0F0F"],
  "--fp-orbit-2": ["#FFFFFF", "#171717"],
  "--fp-orbit-3": ["#FFFFFF", "#262626"],
  "--fp-text-default": ["#171717", "#F5F5F5"],
  "--fp-text-strong": ["#0A0A0A", "#FAFAFA"],
  "--fp-text-muted": ["#636363", "#A1A1A1"],
  "--fp-text-inactive": ["#6E6E6E", "#8A8A8A"],
  "--fp-text-placeholder": ["#6E6E6E", "#8A8A8A"],
  "--fp-text-inverse": ["#FFFFFF", "#0A0A0A"],
  "--fp-border-subtle": ["#E9E9E9", "#262626"],
  "--fp-border-default": ["#D4D4D4", "#333333"],
  "--fp-border-strong": ["#8A8A8A", "#6E6E6E"],
  "--fp-accent": ["#256706", "#73EB48"],
  "--fp-accent-strong": ["#134600", "#BBEDAD"],
  "--fp-accent-brand": ["#73EB48", "#73EB48"],
  "--fp-accent-tint": ["#E6F8E1", "#032400"],
  "--fp-focus-ring": ["#256706", "#73EB48"],
  "--fp-zen-1": ["#F1FFED", "#F1FFED"],
  "--fp-zen-2": ["#E6F8E1", "#E6F8E1"],
  "--fp-zen-3": ["#DBF1D5", "#DBF1D5"],
  "--fp-zen-4": ["#BBEDAD", "#BBEDAD"],
  "--fp-zen-5": ["#73EB48", "#73EB48"],
  "--fp-zen-6": ["#67D73F", "#67D73F"],
  "--fp-zen-7": ["#59BE33", "#59BE33"],
  "--fp-zen-8": ["#48A326", "#48A326"],
  "--fp-zen-9": ["#378516", "#378516"],
  "--fp-zen-10": ["#256706", "#256706"],
  "--fp-zen-11": ["#134600", "#134600"],
  "--fp-zen-12": ["#032400", "#032400"],
  "--fp-accent-secondary": ["#005EB9", "#4C9CFF"],
  "--fp-accent-secondary-brand": ["#4C9CFF", "#4C9CFF"],
  "--fp-accent-secondary-tint": ["#E8F2FE", "#062142"],
  "--fp-quasar-1": ["#F7FAFF", "#F7FAFF"],
  "--fp-quasar-2": ["#E8F2FE", "#E8F2FE"],
  "--fp-quasar-3": ["#D4E6FE", "#D4E6FE"],
  "--fp-quasar-4": ["#AFD1FD", "#AFD1FD"],
  "--fp-quasar-5": ["#4C9CFF", "#4C9CFF"],
  "--fp-quasar-6": ["#1F8AFF", "#1F8AFF"],
  "--fp-quasar-7": ["#0079EA", "#0079EA"],
  "--fp-quasar-8": ["#006BD0", "#006BD0"],
  "--fp-quasar-9": ["#005EB9", "#005EB9"],
  "--fp-quasar-10": ["#094D95", "#094D95"],
  "--fp-quasar-11": ["#0A396D", "#0A396D"],
  "--fp-quasar-12": ["#062142", "#062142"],
  "--fp-accent-tertiary": ["#A60084", "#F24BC6"],
  "--fp-accent-tertiary-brand": ["#F24BC6", "#F24BC6"],
  "--fp-accent-tertiary-tint": ["#FEEAF6", "#3C082F"],
  "--fp-plasma-1": ["#FFF8FC", "#FFF8FC"],
  "--fp-plasma-2": ["#FEEAF6", "#FEEAF6"],
  "--fp-plasma-3": ["#FED8EF", "#FED8EF"],
  "--fp-plasma-4": ["#FDB3E3", "#FDB3E3"],
  "--fp-plasma-5": ["#F24BC6", "#F24BC6"],
  "--fp-plasma-6": ["#EE00BE", "#EE00BE"],
  "--fp-plasma-7": ["#D300A9", "#D300A9"],
  "--fp-plasma-8": ["#BB0095", "#BB0095"],
  "--fp-plasma-9": ["#A60084", "#A60084"],
  "--fp-plasma-10": ["#870D6B", "#870D6B"],
  "--fp-plasma-11": ["#630E4E", "#630E4E"],
  "--fp-plasma-12": ["#3C082F", "#3C082F"],
  "--fp-ink": ["#0D0D0D", "#0D0D0D"],
  "--fp-ink-hover": ["#1C1C1C", "#1C1C1C"],
  "--fp-ink-raised": ["#343434", "#343434"],
  "--fp-ink-line": ["#262626", "#262626"],
  "--fp-ink-rim": ["#BFBFBF", "#BFBFBF"],
  "--fp-ink-text": ["#8A8A8A", "#8A8A8A"],
  "--fp-ink-text-raised": ["#A1A1A1", "#A1A1A1"],
  "--fp-ink-text-strong": ["#F4F4F4", "#F4F4F4"],
  "--fp-white": ["#FFFFFF", "#FFFFFF"],
  "--fp-ink-error": ["#F8615D", "#F8615D"],
  "--fp-ink-success": ["#73EB48", "#73EB48"],
  "--fp-ink-warning": ["#FAA038", "#FAA038"],
  "--fp-ink-info": ["#AFD1FD", "#AFD1FD"],
  "--fp-red-1": ["#FFF8F8", "#FFF8F8"],
  "--fp-red-2": ["#FEECEA", "#FEECEA"],
  "--fp-red-3": ["#FEDBD8", "#FEDBD8"],
  "--fp-red-4": ["#FDBBB4", "#FDBBB4"],
  "--fp-red-5": ["#F8615D", "#F8615D"],
  "--fp-red-6": ["#FF2334", "#FF2334"],
  "--fp-red-7": ["#E70026", "#E70026"],
  "--fp-red-8": ["#CD0021", "#CD0021"],
  "--fp-red-9": ["#B6001C", "#B6001C"],
  "--fp-red-10": ["#940E19", "#940E19"],
  "--fp-red-11": ["#6D0F13", "#6D0F13"],
  "--fp-red-12": ["#42090A", "#42090A"],
  "--fp-amber-1": ["#FFF9F0", "#FFF9F0"],
  "--fp-amber-2": ["#FEEFD6", "#FEEFD6"],
  "--fp-amber-3": ["#FEE0B4", "#FEE0B4"],
  "--fp-amber-4": ["#FDC680", "#FDC680"],
  "--fp-amber-5": ["#FAA038", "#FAA038"],
  "--fp-amber-6": ["#E88600", "#E88600"],
  "--fp-amber-7": ["#C76D00", "#C76D00"],
  "--fp-amber-8": ["#AC5A00", "#AC5A00"],
  "--fp-amber-9": ["#924B00", "#924B00"],
  "--fp-amber-10": ["#773D08", "#773D08"],
  "--fp-amber-11": ["#582C09", "#582C09"],
  "--fp-amber-12": ["#351906", "#351906"],
  "--fp-status-info": ["#094D95", "#AFD1FD"],
  "--fp-status-info-tint": ["#E8F2FE", "#172434"],
  "--fp-status-info-on-tint": ["#094D95", "#AFD1FD"],
  "--fp-status-success": ["#256706", "#73EB48"],
  "--fp-status-success-tint": ["#E6F8E1", "#032400"],
  "--fp-status-success-on-tint": ["#256706", "#73EB48"],
  "--fp-status-warning": ["#924B00", "#FAA038"],
  "--fp-status-warning-tint": ["#FEEFD6", "#351906"],
  "--fp-status-warning-on-tint": ["#924B00", "#FAA038"],
  "--fp-status-error": ["#B6001C", "#F8615D"],
  "--fp-status-error-tint": ["#FEECEA", "#42090A"],
  "--fp-status-error-on-tint": ["#B6001C", "#F8615D"],
  "--fp-focus-edge": ["#48A326", "rgb(115 235 72 / 0.65)"],
  "--fp-error-edge": ["#FF2334", "rgb(248 97 93 / 0.65)"],
  "--fp-button-ink": ["var(--fp-ink)", "var(--fp-ink)"],
  "--fp-button-ink-text": ["var(--fp-ink-text)", "var(--fp-ink-text)"],
  "--fp-button-rim": ["var(--fp-ink-rim)", "var(--fp-ink-rim)"],
  "--fp-button-accent-from": ["var(--fp-accent-brand)", "var(--fp-accent-brand)"],
  "--fp-button-accent-to": ["var(--fp-accent-brand)", "var(--fp-accent-brand)"],
  "--fp-button-on-accent": ["#000000", "#000000"],
  "--fp-button-note": ["#E6F8E1", "#E6F8E1"],
  "--fp-button-on-note": ["#256706", "#256706"],
  "--fp-button-disabled": [
    "color-mix(in srgb, var(--fp-text-default) 8%, transparent)",
    "color-mix(in srgb, var(--fp-text-default) 8%, transparent)",
  ],
  "--fp-shadow-0": ["none", "none"],
  "--fp-shadow-1": ["0 1px 2px #12121010", "0 1px 2px #00000066"],
  "--fp-shadow-2": ["0 4px 12px -2px #12121014, 0 1px 3px #1212100A", "0 4px 12px -2px #00000080"],
  "--fp-shadow-3": [
    "0 16px 40px -8px #12121024, 0 2px 8px #12121014",
    "0 16px 40px -8px #000000B3",
  ],
  "--fp-radius-none": ["0", "0"],
  "--fp-radius-s": ["8px", "8px"],
  "--fp-radius-m": ["16px", "16px"],
  "--fp-radius-l": ["24px", "24px"],
  "--fp-radius-xl": ["32px", "32px"],
  "--fp-radius-pill": ["999px", "999px"],
  "--fp-corner-shape": ["superellipse(1.32)", "superellipse(1.32)"],
  "--fp-motion-fast": ["120ms", "120ms"],
  "--fp-motion-base": ["200ms", "200ms"],
  "--fp-motion-slow": ["320ms", "320ms"],
  "--fp-motion-ease-out": ["cubic-bezier(0, 0, 0.2, 1)", "cubic-bezier(0, 0, 0.2, 1)"],
  "--fp-motion-ease-snap": ["cubic-bezier(0.23, 1, 0.32, 1)", "cubic-bezier(0.23, 1, 0.32, 1)"],
  "--fp-motion-ease-in-out": ["cubic-bezier(0.4, 0, 0.2, 1)", "cubic-bezier(0.4, 0, 0.2, 1)"],
};

const lockedBandB: Readonly<Record<string, ModePair>> = {
  "--fp-orbit-0": ["#D4D4D4", "#262626"],
  "--fp-text-muted": ["#262626", "#A1A1A1"],
  "--fp-text-inactive": ["#525252", "#8A8A8A"],
  "--fp-text-placeholder": ["#525252", "#8A8A8A"],
  "--fp-accent": ["#134600", "#73EB48"],
};

interface ContrastPair {
  readonly fg: string;
  readonly mode: 0 | 1;
  readonly bg: string;
  readonly min: number;
  readonly alpha?: number;
}

function bothModes(fg: string, bg: string, min: number, alpha?: number): readonly ContrastPair[] {
  return ([0, 1] as const).map((mode) => ({ fg, mode, bg, min, alpha }));
}

const statusNames = ["info", "success", "warning", "error"] as const;
const inkBodies = ["--fp-ink", "--fp-ink-hover"] as const;

const bandAContrastPairs: readonly ContrastPair[] = [
  ...bothModes("--fp-text-default", "--fp-orbit-0", 4.5),
  ...bothModes("--fp-text-strong", "--fp-orbit-0", 4.5),
  ...bothModes("--fp-text-muted", "--fp-orbit-0", 4.5),
  ...bothModes("--fp-text-inactive", "--fp-orbit-0", 3),
  ...bothModes("--fp-text-placeholder", "--fp-orbit-0", 3),
  ...bothModes("--fp-text-inverse", "--fp-accent", 4.5),
  ...bothModes("--fp-text-inverse", "--fp-accent-strong", 4.5),
  ...["--fp-accent", "--fp-accent-secondary", "--fp-accent-tertiary"].flatMap((accent) => [
    ...bothModes(accent, "--fp-orbit-0", 4.5),
    ...bothModes(accent, `${accent}-tint`, 4.5),
  ]),
  ...["--fp-orbit--1", "--fp-orbit-0", "--fp-orbit-1"].flatMap((bed) =>
    bothModes("--fp-focus-ring", bed, 3),
  ),
  ...bothModes("--fp-focus-ring", "--fp-orbit-0", 3, 0.65),
  ...statusNames.flatMap((status) => [
    ...bothModes(`--fp-status-${status}`, "--fp-orbit-0", 4.5),
    ...bothModes(`--fp-status-${status}-on-tint`, `--fp-status-${status}-tint`, 4.5),
  ]),
  ...inkBodies.flatMap((body) => [
    ...bothModes("--fp-ink-text", body, 4.5),
    ...bothModes("--fp-ink-text-strong", body, 4.5),
  ]),
  ...bothModes("--fp-ink-text-strong", "--fp-ink-raised", 4.5),
  ...bothModes("--fp-ink-text-raised", "--fp-ink-raised", 4.5),
  ...statusNames.flatMap((status) => bothModes(`--fp-ink-${status}`, "--fp-ink", 4.5)),
  ...["--fp-focus-edge", "--fp-error-edge"].flatMap((edge) => [
    ...bothModes(edge, "--fp-orbit-0", 3),
    ...bothModes(edge, "--fp-ink", 3),
  ]),
  ...bothModes("--fp-button-on-accent", "--fp-button-accent-from", 4.5),
  ...bothModes("--fp-button-ink-text", "--fp-button-ink", 4.5),
  ...bothModes("--fp-button-on-note", "--fp-button-note", 4.5),
];

const bandBContrastPairs: readonly ContrastPair[] = [
  ...bothModes("--fp-text-default", "--fp-orbit-0", 4.5),
  ...bothModes("--fp-text-muted", "--fp-orbit-0", 4.5),
  ...bothModes("--fp-text-inactive", "--fp-orbit-0", 3),
  ...bothModes("--fp-text-placeholder", "--fp-orbit-0", 3),
  ...bothModes("--fp-accent", "--fp-orbit-0", 4.5),
  { fg: "--fp-focus-ring", mode: 0, bg: "--fp-orbit-0", min: 3 },
];

function sameValue(actual: string, expected: string): boolean {
  return actual.toLowerCase() === expected.toLowerCase();
}

function resolveMap(tokens: readonly TokenEntry[]): Map<string, ModePair> {
  return new Map(tokens.map((entry) => [entry.name, entry.pair]));
}

function applyOverrides(
  base: readonly TokenEntry[],
  overrides: readonly TokenEntry[],
): readonly TokenEntry[] {
  const overridden = new Set(overrides.map((entry) => entry.name));
  return [...base.filter((entry) => !overridden.has(entry.name)), ...overrides];
}

function assertMatchesLock(
  tokens: readonly TokenEntry[],
  lock: Readonly<Record<string, ModePair>>,
  label: string,
): void {
  const byName = resolveMap(tokens);
  const lockedNames = new Set(Object.keys(lock));
  const extra = [...byName.keys()].filter((name) => !lockedNames.has(name));
  if (extra.length > 0) {
    throw new Error(`Theme plasma drift (${label}): unexpected tokens ${extra.join(", ")}`);
  }
  for (const [name, expected] of Object.entries(lock)) {
    const actual = byName.get(name);
    if (actual === undefined) {
      throw new Error(`Theme plasma drift (${label}): ${name} missing from emission data`);
    }
    for (const mode of [0, 1] as const) {
      if (!sameValue(actual[mode], expected[mode])) {
        throw new Error(
          `Theme plasma drift (${label}): ${name} ${mode === 0 ? "light" : "dark"}\n  locked: ${expected[mode]}\n  got:    ${actual[mode]}`,
        );
      }
    }
  }
}

interface Color {
  readonly channels: readonly [number, number, number];
  readonly alpha: number;
}

export function parseColor(value: string): Color {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (hex !== null) {
    const [, red, green, blue] = hex;
    return {
      channels: [
        Number.parseInt(red, 16) / 255,
        Number.parseInt(green, 16) / 255,
        Number.parseInt(blue, 16) / 255,
      ],
      alpha: 1,
    };
  }
  const rgb = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(value);
  if (rgb !== null) {
    const [, red, green, blue, alpha] = rgb;
    return {
      channels: [Number(red) / 255, Number(green) / 255, Number(blue) / 255],
      alpha: Number(alpha),
    };
  }
  throw new Error(`Contrast check expects #rrggbb or rgb(r g b / a), got "${value}"`);
}

export function composite(top: Color, bottom: Color): Color {
  if (bottom.alpha !== 1) {
    throw new Error("Contrast check needs an opaque background");
  }
  const blend = (index: 0 | 1 | 2): number =>
    top.channels[index] * top.alpha + bottom.channels[index] * (1 - top.alpha);
  return { channels: [blend(0), blend(1), blend(2)], alpha: 1 };
}

function linearChannel(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(color: Color): number {
  const [red, green, blue] = color.channels.map(linearChannel);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(fg: string, bg: string, alpha = 1): number {
  const background = parseColor(bg);
  const source = parseColor(fg);
  const foreground = composite({ ...source, alpha: source.alpha * alpha }, background);
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

function resolveValue(map: Map<string, ModePair>, name: string, mode: 0 | 1): string | undefined {
  const value = map.get(name)?.[mode];
  const reference = value === undefined ? null : /^var\((--fp-[a-z0-9-]+)\)$/.exec(value);
  return reference === null ? value : resolveValue(map, reference[1], mode);
}

function assertContrast(
  pairs: readonly ContrastPair[],
  map: Map<string, ModePair>,
  label: string,
): void {
  for (const pair of pairs) {
    const fg = resolveValue(map, pair.fg, pair.mode);
    const bg = resolveValue(map, pair.bg, pair.mode);
    if (fg === undefined || bg === undefined) {
      throw new Error(
        `Theme plasma contrast (${label}): unknown token in pair ${pair.fg} on ${pair.bg}`,
      );
    }
    const ratio = contrastRatio(fg, bg, pair.alpha);
    if (ratio < pair.min) {
      throw new Error(
        `Theme plasma AA failure (${label}): ${pair.fg} on ${pair.bg} ${
          pair.mode === 0 ? "light" : "dark"
        } = ${ratio.toFixed(2)}:1 < ${pair.min}:1`,
      );
    }
  }
}

function isCascadeSplit(name: string): boolean {
  return (cascadeSplitShadows as readonly string[]).includes(name);
}

function expectedMainValue(entry: TokenEntry): string {
  if (isCascadeSplit(entry.name)) {
    return entry.pair[0].toLowerCase();
  }
  if (entry.pair[0] === entry.pair[1]) {
    return entry.pair[0].toLowerCase();
  }
  return `light-dark(${entry.pair[0].toLowerCase()}, ${entry.pair[1].toLowerCase()})`;
}

function assertRenderedStructure(css: string): void {
  const modeTrio = [
    /^:root \{\n {2}color-scheme: light dark;\n\}$/m,
    /^\[data-mode="light"\] \{\n {2}color-scheme: light;\n\}$/m,
    /^\[data-mode="dark"\] \{\n {2}color-scheme: dark;\n\}$/m,
  ];
  for (const pattern of modeTrio) {
    if (!pattern.test(css)) {
      throw new Error(`Theme plasma render: color-scheme mode rule missing (${pattern})`);
    }
  }
  const mainStart = css.indexOf(":where(:root) {");
  const mainEnd = css.indexOf("\n}\n", mainStart);
  if (mainStart < 0 || mainEnd < 0) {
    throw new Error("Theme plasma render: main :where(:root) block not found");
  }
  const mainBlock = css.slice(mainStart, mainEnd);
  const found = new Map(
    [...mainBlock.matchAll(/^ {2}(--fp-[a-z0-9-]+): (.*);(?: \/\* DRAFT \*\/)?$/gm)].map(
      (match) => [match[1], match[2]],
    ),
  );
  if (found.size !== bandATokens.length) {
    throw new Error(
      `Theme plasma render: main block holds ${found.size} declarations, expected ${bandATokens.length}`,
    );
  }
  for (const entry of bandATokens) {
    const actual = found.get(entry.name);
    if (actual === undefined) {
      throw new Error(`Theme plasma render: ${entry.name} missing from main block`);
    }
    if (actual !== expectedMainValue(entry)) {
      throw new Error(
        `Theme plasma render: ${entry.name}\n  expected: ${expectedMainValue(entry)}\n  got:      ${actual}`,
      );
    }
  }
  const bandBStart = css.indexOf('[data-bed="b"] {');
  const bandBEnd = css.indexOf("\n}", bandBStart);
  const bandBBlock = css.slice(bandBStart, bandBEnd);
  for (const entry of bandBOverrides) {
    const expected = `light-dark(${entry.pair[0].toLowerCase()}, ${entry.pair[1].toLowerCase()})`;
    if (!bandBBlock.includes(`${entry.name}: ${expected};`)) {
      throw new Error(`Theme plasma render: Band B override for ${entry.name} missing or wrong`);
    }
  }
  for (const name of cascadeSplitShadows) {
    const entry = bandATokens.find((token) => token.name === name);
    if (entry === undefined) {
      throw new Error(`Theme plasma render: ${name} missing from emission data`);
    }
    const darkDecl = `${name}: ${entry.pair[1].toLowerCase()};`;
    const darkAttr = css.slice(css.indexOf('[data-mode="dark"] {'));
    const osDark = css.slice(css.indexOf("@media (prefers-color-scheme: dark) {"));
    if (!darkAttr.includes(darkDecl)) {
      throw new Error(`Theme plasma render: dark cascade override for ${name} missing`);
    }
    if (!osDark.includes(darkDecl)) {
      throw new Error(`Theme plasma render: OS-dark cascade override for ${name} missing`);
    }
  }
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {"));
  for (const name of ["--fp-motion-fast", "--fp-motion-base", "--fp-motion-slow"]) {
    if (!reduced.includes(`${name}: 1ms;`)) {
      throw new Error(`Theme plasma render: reduced-motion collapse for ${name} missing`);
    }
  }
}

export function assertThemePlasmaInvariants(): ThemePlasmaSummary {
  assertMatchesLock(bandATokens, lockedBandA, "Band A");
  assertMatchesLock(bandBOverrides, lockedBandB, "Band B");
  const bandBMap = resolveMap(applyOverrides(bandATokens, bandBOverrides));
  assertContrast(bandAContrastPairs, resolveMap(bandATokens), "Band A");
  assertContrast(bandBContrastPairs, bandBMap, "Band B");
  assertRenderedStructure(renderThemePlasmaCss());
  return {
    tokens: bandATokens.length,
    themed: bandATokens.filter(
      (entry) => entry.pair[0] !== entry.pair[1] && !isCascadeSplit(entry.name),
    ).length,
    cascadeSplit: cascadeSplitShadows.length,
    bandOverrides: bandBOverrides.length,
    lockedPairs: Object.keys(lockedBandA).length + Object.keys(lockedBandB).length,
    contrastPairs: bandAContrastPairs.length + bandBContrastPairs.length,
  };
}

function declaration(entry: TokenEntry, draft: boolean, indent = "  "): string {
  const value =
    entry.pair[0] === entry.pair[1]
      ? entry.pair[0].toLowerCase()
      : `light-dark(${entry.pair[0].toLowerCase()}, ${entry.pair[1].toLowerCase()})`;
  return `${indent}${entry.name}: ${value};${draft ? " /* DRAFT */" : ""}`;
}

function plainDeclaration(name: string, value: string, draft: boolean, indent = "  "): string {
  return `${indent}${name}: ${value.toLowerCase()};${draft ? " /* DRAFT */" : ""}`;
}

const fileHeader = `/*
  Generated by tooling/tokens/generate-fluid-tokens.ts (npm run tokens). Do not edit.

  Colors ride light-dark(): data-mode="light|dark" forces a mode, otherwise the
  OS preference decides. Shadows cannot ride light-dark(), so their dark values
  sit under [data-mode="dark"] and the OS-dark media query. Defaults use
  :where(:root) so any [data-theme] rule can override them.

  Color values mirror the variables in design/fluid-plasma.figcraft.
  Radius, shadow and motion values are drafts.
*/
`;

export function renderThemePlasmaCss(): string {
  const lines: string[] = [fileHeader];
  lines.push(":root {", "  color-scheme: light dark;", "}", "");
  lines.push('[data-mode="light"] {', "  color-scheme: light;", "}", "");
  lines.push('[data-mode="dark"] {', "  color-scheme: dark;", "}", "");
  lines.push(":where(:root) {");
  for (const group of tokenGroups) {
    lines.push(`  /* ${group.comment} */`);
    for (const entry of group.tokens) {
      lines.push(
        isCascadeSplit(entry.name)
          ? plainDeclaration(entry.name, entry.pair[0], true)
          : declaration(entry, group.draft === true),
      );
    }
    lines.push("");
  }
  lines.pop();
  lines.push("}", "");
  lines.push("@media (prefers-color-scheme: dark) {");
  lines.push('  /* OS dark unless data-mode="light" (DRAFT shadow values) */');
  lines.push('  :where(:root:not([data-mode="light"])) {');
  lines.push(
    ...cascadeSplitShadows.map((name) =>
      plainDeclaration(
        name,
        bandATokens.find((token) => token.name === name)!.pair[1],
        true,
        "    ",
      ),
    ),
  );
  lines.push("  }", "}", "");
  lines.push('[data-mode="dark"] {');
  lines.push("  /* Forced dark (DRAFT shadow values) */");
  lines.push(
    ...cascadeSplitShadows.map((name) =>
      plainDeclaration(name, bandATokens.find((token) => token.name === name)!.pair[1], true, "  "),
    ),
  );
  lines.push("}", "");
  lines.push(`/* Band B bed variant - live A/B specimen hook for the docs site.
   Beds move to silica-6/silica-5; the light remaps keep Band B
   AA (muted, inactive/placeholder, accent text); dark values are unchanged. */`);
  lines.push('[data-bed="b"] {');
  lines.push(...bandBOverrides.map((entry) => declaration(entry, false)));
  lines.push("}", "");
  lines.push("@media (prefers-reduced-motion: reduce) {");
  lines.push("  /* Durations collapse to 1ms; easings are kept (DRAFT) */");
  lines.push("  :root {");
  lines.push(
    ...["fast", "base", "slow"].map((step) =>
      plainDeclaration(`--fp-motion-${step}`, "1ms", true, "    "),
    ),
  );
  lines.push(
    ...motionTokens
      .filter((entry) => entry.name.includes("ease"))
      .map((entry) => declaration(entry, true, "    ")),
  );
  lines.push("  }", "}");
  return lines.join("\n") + "\n";
}
