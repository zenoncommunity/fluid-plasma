import { type ArtShape } from "../runtime/art.ts";

export const PILLAR_ART: { width: number; height: number; shapes: readonly ArtShape[] } = {
  width: 105.38,
  height: 148.49,
  shapes: [
    { d: "M52.69 76.49L102.19 105.74L52.69 134.99L3.19 105.74L52.69 76.49Z", fill: "#8B968B" },
    { d: "M3.19 105.74L52.69 134.99L52.69 148.49L3.19 119.24L3.19 105.74Z", fill: "#566056" },
    { d: "M102.19 105.74L52.69 134.99L52.69 148.49L102.19 119.24L102.19 105.74Z", fill: "#3C443C" },
    {
      d: "M52.69 12.64L105.38 42.75L52.69 72.85L0 42.75L52.69 12.64ZM52.69 21.42L89.99 42.75L52.69 64.08L15.39 42.75L52.69 21.42Z",
      fill: "#3F9E28",
      evenOdd: true,
    },
    {
      d: "M52.69 27.94L105.38 58.05L52.69 88.15L0 58.05L52.69 27.94ZM52.69 36.72L89.99 58.05L52.69 79.38L15.39 58.05L52.69 36.72Z",
      fill: "#3F9E28",
      evenOdd: true,
    },
    {
      d: "M52.69 43.24L105.38 73.35L52.69 103.45L0 73.35L52.69 43.24ZM52.69 52.02L89.99 73.35L52.69 94.67L15.39 73.35L52.69 52.02Z",
      fill: "#3F9E28",
      evenOdd: true,
    },
    { d: "M21.19 18L52.69 36L52.69 123.74L21.19 105.74L21.19 18Z", fill: "#7D887D" },
    { d: "M84.19 18L52.69 36L52.69 123.74L84.19 105.74L84.19 18Z", fill: "#535C53" },
    { d: "M52.69 0L84.19 18L52.69 36L21.19 18L52.69 0Z", fill: "#AAB5AA" },
    {
      d: "M0 42.75L52.69 72.85L105.38 42.75L89.99 42.75L52.69 64.08L15.39 42.75L0 42.75Z",
      fill: "var(--fp-accent-brand)",
    },
    {
      d: "M0 58.05L52.69 88.15L105.38 58.05L89.99 58.05L52.69 79.38L15.39 58.05L0 58.05Z",
      fill: "var(--fp-accent-brand)",
    },
    {
      d: "M0 73.34L52.69 103.45L105.38 73.34L89.99 73.34L52.69 94.67L15.39 73.34L0 73.34Z",
      fill: "var(--fp-accent-brand)",
    },
  ],
};

export const FLOOR_ART: { width: number; height: number; shapes: readonly ArtShape[] } = {
  width: 220,
  height: 300,
  shapes: [
    { d: "M-136.84 39.54L105.16 160.54", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M-136.84 286.38L105.16 165.38", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M-105.38 55.27L136.62 176.27", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M-105.38 270.65L136.62 149.65", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M-73.92 71L168.08 192", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M-73.92 254.92L168.08 133.92", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M-42.46 86.73L199.54 207.73", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M-42.46 239.19L199.54 118.19", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M-11 102.46L231 223.46", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M-11 223.46L231 102.46", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M20.46 118.19L262.46 239.19", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M20.46 207.73L262.46 86.73", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M51.92 133.92L293.92 254.92", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M51.92 192L293.92 71", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M83.38 149.65L325.38 270.65", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M83.38 176.27L325.38 55.27", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M114.84 165.38L356.84 286.38", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
    { d: "M114.84 160.54L356.84 39.54", stroke: "#1C3315", strokeWidth: 1, cap: "round" },
  ],
};
