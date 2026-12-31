import { expect, test, vi } from "vitest";

import { tick } from "./styles.ts";

import { CHIP_ART } from "../src/components/badge-chips.ts";
import { FpBadge, type FpChipType } from "../src/components/badge.ts";
FpBadge.define();

async function make(chip: string, text: string, attrs: Record<string, string> = {}) {
  const el = document.createElement("fp-badge") as FpBadge;
  el.setAttribute("chip", chip);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.textContent = text;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const mark = (el: Element) => el.querySelector<HTMLElement>('[data-fp-part="mark"]')!;

test("all 22 chips draw a mark before live text", async () => {
  const types = Object.keys(CHIP_ART) as FpChipType[];
  expect(types).toHaveLength(22);
  for (const type of types) {
    const el = await make(type, "z1qzal…4dkp");
    expect(el.firstElementChild, type).toBe(mark(el));
    expect(mark(el).querySelectorAll("path").length, type).toBeGreaterThan(0);
    expect(el.textContent, type).toBe("z1qzal…4dkp");
    expect(getComputedStyle(el).blockSize, type).toBe("24px");
    expect(getComputedStyle(el).fontFamily, type).toContain("CodexMono");
    el.remove();
  }
});

test("checking and sentry are dashed, the rest are not", async () => {
  for (const type of Object.keys(CHIP_ART)) {
    const el = await make(type, "name");
    const dashed = type === "checking" || type === "sentry";
    expect(getComputedStyle(el).borderTopStyle === "dashed", type).toBe(dashed);
    el.remove();
  }
});

test("the mark names the type unless the text already says it", async () => {
  const unsaid = await make("address", "z1qzal…4dkp");
  expect(mark(unsaid).getAttribute("role")).toBe("img");
  expect(mark(unsaid).getAttribute("aria-label")).toBe("Address");
  const said = await make("plasma", "Plasma 84,000");
  expect(mark(said).getAttribute("aria-hidden")).toBe("true");
  expect(mark(said).hasAttribute("role")).toBe(false);
});

test("the token mark takes the first letter of the text", async () => {
  const same = await make("token", "MX");
  expect(mark(same).hasAttribute("data-letter")).toBe(false);
  const drawn = mark(same).querySelectorAll("path").length;
  const other = await make("token", "vCur");
  expect(mark(other).getAttribute("data-letter")).toBe("V");
  expect(mark(other).querySelectorAll("path")).toHaveLength(drawn - 1);
});

test("a chip links, keeps its mark across new text and can stop being one", async () => {
  const el = await make("momentum", "9,012,455", { href: "#momentum" });
  const link = el.querySelector('a[data-fp-part="link"]')!;
  expect(link.getAttribute("href")).toBe("#momentum");
  expect(link.firstElementChild).toBe(mark(el));
  link.textContent = "9,012,456";
  el.removeAttribute("href");
  await el.updateComplete;
  expect(el.querySelector("a")).toBeNull();
  el.textContent = "9,012,457";
  await tick();
  expect(mark(el)).not.toBeNull();
  el.removeAttribute("chip");
  await el.updateComplete;
  expect(mark(el)).toBeNull();
  expect(el.textContent).toBe("9,012,457");
  expect(getComputedStyle(el).blockSize).toBe("22px");
});

test("a chip follows edits to its text, plain or linked", async () => {
  for (const attrs of [{}, { href: "#thing" }] as Record<string, string>[]) {
    const token = await make("token", "Alpha", attrs);
    const plasma = await make("plasma", "Plasma", attrs);
    const home = (el: Element) => el.querySelector("a") ?? el;
    const words = (el: Element) => [...home(el).childNodes].find((node) => node instanceof Text)!;
    words(token).textContent = "Beta";
    words(plasma).textContent = "Other";
    await tick();
    expect(mark(token).getAttribute("data-letter")).toBe("B");
    expect(mark(plasma).getAttribute("aria-label")).toBe("Plasma");
    expect(mark(plasma).getAttribute("role")).toBe("img");
    expect(mark(plasma).hasAttribute("aria-hidden")).toBe(false);
    words(plasma).textContent = "Plasma 5";
    home(token).textContent = "Gamma";
    await tick();
    expect(mark(plasma).getAttribute("aria-hidden")).toBe("true");
    expect(mark(token).parentElement).toBe(home(token));
    expect(mark(token).getAttribute("data-letter")).toBe("G");
    const changes: MutationRecord[] = [];
    const watch = new MutationObserver((records) => changes.push(...records));
    watch.observe(token, { subtree: true, childList: true, attributes: true });
    await tick();
    watch.disconnect();
    expect(changes).toHaveLength(0);
    token.remove();
    plasma.remove();
  }
});

test("a chip on the page draws once the art is registered", async () => {
  const el = await make("hash", "a1b2…9f0c");
  FpBadge.registerChips({ hash: undefined });
  expect(mark(el)).toBeNull();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  FpBadge.registerChips(CHIP_ART);
  expect(mark(el)).not.toBeNull();
  warn.mockRestore();
});

test("an unknown chip keeps its text and takes no mark", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const el = await make("dragon", "Smaug");
  expect(mark(el)).toBeNull();
  expect(el.textContent).toBe("Smaug");
  warn.mockRestore();
});
