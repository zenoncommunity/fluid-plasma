import { expect, test } from "vitest";

import { resolved } from "./styles.ts";

import { FpText } from "../src/components/text.ts";
FpText.define();

function make(markup = "x"): FpText {
  const el = document.createElement("fp-text") as FpText;
  el.innerHTML = markup;
  document.body.appendChild(el);
  return el;
}

test("keeps its children as authored (no shadow root, no injected style)", () => {
  const el = document.createElement("fp-text") as FpText;
  el.innerHTML = "Protocol <a href='#h'>handshake</a> complete";
  const link = el.querySelector("a");
  document.body.appendChild(el);
  expect(el.shadowRoot).toBeNull();
  expect(el.querySelector("a")).toBe(link);
  expect(el.querySelector("style")).toBeNull();
  expect(el.textContent).toBe("Protocol handshake complete");
});

test("size recipes map to the fluid type scale", async () => {
  const el = make();
  for (const [size, token] of [
    ["caption", "--fp-fsize--1"],
    ["body", "--fp-fsize-0"],
    ["title", "--fp-fsize-0-1"],
    ["heading", "--fp-fsize-2-3"],
    ["display", "--fp-fsize-3-4"],
  ] as const) {
    el.size = size;
    await el.updateComplete;
    expect(getComputedStyle(el).fontSize, size).toBe(resolved("font-size", `var(${token})`));
  }
});

test("heading and display recipes carry extrabold weight and negative tracking", async () => {
  const el = make();
  for (const size of ["heading", "display"] as const) {
    el.size = size;
    await el.updateComplete;
    const style = getComputedStyle(el);
    expect(style.fontWeight, size).toBe(resolved("font-weight", "var(--fp-weight-extrabold)"));
    expect(parseFloat(style.letterSpacing), size).toBeLessThan(0);
  }
});

test("tone roles bind semantic text tokens", async () => {
  const el = make("muted copy");
  for (const [tone, token] of [
    ["default", "--fp-text-default"],
    ["strong", "--fp-text-strong"],
    ["muted", "--fp-text-muted"],
    ["inactive", "--fp-text-inactive"],
    ["inverse", "--fp-text-inverse"],
    ["accent", "--fp-accent"],
    ["success", "--fp-status-success"],
    ["error", "--fp-status-error"],
  ] as const) {
    el.tone = tone;
    await el.updateComplete;
    expect(getComputedStyle(el).color, tone).toBe(resolved("color", `var(${token})`));
  }
});

test("weight prop overrides the role weight", async () => {
  const el = make("medium emphasis");
  el.weight = "medium";
  await el.updateComplete;
  expect(getComputedStyle(el).fontWeight).toBe(resolved("font-weight", "var(--fp-weight-medium)"));
});

test("code variant binds the CodexMono technical family", async () => {
  const el = make("0x1f984a3c");
  el.code = true;
  await el.updateComplete;
  expect(getComputedStyle(el).fontFamily).toBe(resolved("font-family", "var(--fp-font-code)"));
  expect(getComputedStyle(el).fontFamily).toContain("CodexMono");
});

test("clip renders the one-line ellipsis policy", async () => {
  const el = make("0x1f984a3c000000000000000000000000deadbeef");
  el.clip = true;
  await el.updateComplete;
  const style = getComputedStyle(el);
  expect(style.whiteSpace).toBe("nowrap");
  expect(style.textOverflow).toBe("ellipsis");
  expect(style.overflow).toBe("hidden");
});

test("attribute reflects to property and back", () => {
  const el = make("hi");
  el.setAttribute("size", "display");
  expect(el.size).toBe("display");
  el.size = "caption";
  expect(el.getAttribute("size")).toBe("caption");
});

test("prerendered light-DOM markup survives connect (HTML-first hydration)", () => {
  const host = make("<em>Prerendered</em>");
  expect(host.querySelector("em")!.textContent).toBe("Prerendered");
  expect(host.getAttribute("hydrated")).toBe("");
});
