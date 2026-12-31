import { expect, test } from "vitest";

import "@znn/fp-icons";

import { reducedMotion, resolved, tick } from "./styles.ts";

import { FpMobileListRow } from "../src/components/mobile-list-row.ts";
FpMobileListRow.define();

async function make(attributes: string): Promise<FpMobileListRow> {
  document.body.innerHTML = `<fp-mobile-list-row ${attributes}></fp-mobile-list-row>`;
  await tick();
  return document.querySelector("fp-mobile-list-row")!;
}

const part = (el: Element, name: string): HTMLElement =>
  el.querySelector<HTMLElement>(`[data-fp-part="${name}"]`)!;

test("each type picks its title, icon and color", async () => {
  for (const [type, title, icon, token] of [
    ["sent", "Sent", "arrow-up", "--fp-ink-text-strong"],
    ["received", "Received", "arrow-down", "--fp-accent-brand"],
    ["pending", "Pending", "droplet", "--fp-ink-warning"],
    ["failed", "Failed", "x", "--fp-ink-error"],
  ]) {
    const el = await make(`type="${type}" amount="1 ZNN"`);
    expect(part(el, "title").textContent).toBe(title);
    if (type === "pending") {
      expect(part(el, "blob").getAttribute("variant")).toBe("droplet");
      expect(getComputedStyle(part(el, "glyph")).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    } else {
      expect(part(el, "icon").getAttribute("name")).toBe(icon);
    }
    expect(getComputedStyle(part(el, "glyph")).color).toBe(resolved("color", `var(${token})`));
  }
});

test("rows are 64px buttons or links", async () => {
  const el = await make('address="z1" amount="1" age="now"');
  expect(part(el, "control").localName).toBe("button");
  expect(part(el, "control").getBoundingClientRect().height).toBe(64);
  el.href = "/tx";
  await tick();
  expect(part(el, "control").localName).toBe("a");
  expect(part(el, "amount").textContent).toBe("1");
});

test("loading swaps in placeholders and back, without duplicates", async () => {
  await reducedMotion("reduce");
  const el = await make('loading amount="1"');
  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(part(el, "control").localName).toBe("div");
  expect(part(el, "control").getAttribute("aria-label")).toBe("Loading");
  el.loading = false;
  await tick();
  expect(el.querySelectorAll("button").length).toBe(1);
  expect(getComputedStyle(part(el, "control")).transitionDuration).toBe("0s");
  await reducedMotion("no-preference");
});
