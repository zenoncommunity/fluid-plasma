import { expect, test } from "vitest";

import { resolved, settles } from "./styles.ts";

import { FpZts } from "../src/components/zts.ts";
FpZts.define();

async function make(attrs: Record<string, string> = {}): Promise<FpZts> {
  const el = document.createElement("fp-zts") as FpZts;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const paths = (el: FpZts) => [...el.querySelectorAll("path")];
const fills = (el: FpZts) => paths(el).map((path) => getComputedStyle(path).fill);
const symbolOf = (el: FpZts) => el.querySelector("text");

test("draws the ZNN coin in the brand accent by default", async () => {
  const el = await make();
  expect(el.getAttribute("token")).toBe("znn");
  expect(el.getAttribute("design")).toBe("coin");
  expect(el.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 64 64");
  expect(paths(el)).toHaveLength(4);
  expect(fills(el)).toContain(resolved("color", "var(--fp-accent-brand)"));
});

test("each token takes its own accent", async () => {
  for (const [token, accent] of [
    ["qsr", "--fp-accent-secondary-brand"],
    ["zts", "--fp-accent-tertiary-brand"],
  ]) {
    const el = await make({ token });
    expect(fills(el), token).toContain(resolved("color", `var(${accent})`));
  }
});

test("sizes s, m, l and xl are 24, 40, 64 and 96 pixels", async () => {
  const el = await make();
  for (const [size, pixels] of [
    ["s", "24px"],
    ["m", "40px"],
    ["l", "64px"],
    ["xl", "96px"],
  ] as const) {
    el.size = size;
    await el.updateComplete;
    await settles(() => getComputedStyle(el).width, pixels);
    await settles(() => `${el.querySelector("svg")!.getBoundingClientRect().width}px`, pixels);
  }
});

test("symbol sets a letter in real text on the zts coin only", async () => {
  const el = await make({ token: "zts" });
  expect(symbolOf(el)).toBeNull();
  expect(paths(el)).toHaveLength(4);
  el.symbol = "MX";
  await el.updateComplete;
  expect(symbolOf(el)!.textContent).toBe("M");
  expect(paths(el)).toHaveLength(3);
  expect(getComputedStyle(symbolOf(el)!).fontFamily).toContain("CodexMono");
  el.token = "znn";
  await el.updateComplete;
  expect(symbolOf(el)).toBeNull();
  expect(paths(el)).toHaveLength(4);
});

test("share lights whole twelfths of the ring", async () => {
  const el = await make({ design: "ring" });
  const lit = () => {
    const accent = resolved("color", "var(--fp-accent-brand)");
    return paths(el)
      .slice(0, 24)
      .filter((path) => getComputedStyle(path).fill === accent).length;
  };
  expect(lit()).toBe(1);
  for (const [share, count] of [
    ["0", 0],
    ["0.001", 1],
    ["0.5", 6],
    ["1", 12],
    ["7", 12],
    ["nonsense", 1],
  ] as const) {
    el.share = share;
    await el.updateComplete;
    expect(lit(), share).toBe(count);
  }
});

test("every staked design draws znn and qsr, and zts falls back to the coin", async () => {
  for (const design of ["column", "ring", "plates", "vault"]) {
    for (const token of ["znn", "qsr"]) {
      const el = await make({ design, token });
      expect(el.querySelector("svg")!.getAttribute("viewBox"), design).toBe("0 0 64 66");
      expect(paths(el).length, `${design} ${token}`).toBeGreaterThan(5);
    }
    const generic = await make({ design, token: "zts" });
    expect(generic.querySelector("svg")!.getAttribute("viewBox"), design).toBe("0 0 64 64");
  }
});

test("an unknown token or design still draws a coin", async () => {
  const el = await make({ token: "doge", design: "pyramid" });
  expect(paths(el)).toHaveLength(4);
});

test("is decoration without a label and a named image with one", async () => {
  const el = await make();
  expect(el.getAttribute("aria-hidden")).toBe("true");
  expect(el.hasAttribute("role")).toBe(false);
  el.label = "ZNN";
  await el.updateComplete;
  expect(el.getAttribute("role")).toBe("img");
  expect(el.getAttribute("aria-label")).toBe("ZNN");
  expect(el.hasAttribute("aria-hidden")).toBe(false);
});

test("reconnecting keeps one svg", async () => {
  const el = await make();
  el.remove();
  document.body.append(el);
  await el.updateComplete;
  expect(el.querySelectorAll("svg")).toHaveLength(1);
});
