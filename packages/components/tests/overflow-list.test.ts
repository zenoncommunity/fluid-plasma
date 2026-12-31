import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { tick } from "./styles.ts";

import { FpOverflowList } from "../src/components/overflow-list.ts";
FpOverflowList.define();

const ITEMS = ["ZNN", "QSR", "Plasma", "Pillar", "Sentinel"]
  .map((name) => `<span>${name}</span>`)
  .join("");

async function make(width: number, extra = ""): Promise<FpOverflowList> {
  document.body.innerHTML = `<div style="inline-size:${width}px"><fp-overflow-list ${extra}>${ITEMS}</fp-overflow-list></div>`;
  await tick();
  return document.querySelector("fp-overflow-list")!;
}

const more = (el: Element): HTMLButtonElement => el.querySelector('[data-fp-part="more"]')!;
const hidden = (el: Element): number => el.querySelectorAll("[data-overflowed]").length;

test("everything stays in line when it fits", async () => {
  const el = await make(600);
  expect(hidden(el)).toBe(0);
  expect(more(el).hidden).toBe(true);
});

test("narrow lines move the rest behind a counted button and follow resizing", async () => {
  const el = await make(170);
  const count = hidden(el);
  expect(count).toBeGreaterThan(0);
  expect(more(el).textContent).toBe(`+${count}`);
  expect(more(el).getAttribute("aria-label")).toBe(`${count} more`);
  expect(more(el).getBoundingClientRect().right).toBeLessThanOrEqual(
    el.getBoundingClientRect().right + 0.5,
  );
  el.parentElement!.style.inlineSize = "600px";
  await expect.poll(() => hidden(el)).toBe(0);
});

test("max limits the line and the menu picks hidden items with arrow keys", async () => {
  const el = await make(600, 'max="2"');
  expect(more(el).textContent).toBe("+3");
  const seen: string[] = [];
  el.addEventListener("overflow-select", (event) => seen.push((event as CustomEvent).detail.value));
  await userEvent.click(more(el));
  await tick();
  expect(more(el).getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement!.textContent).toBe("Plasma");
  await userEvent.keyboard("{ArrowDown}");
  expect(document.activeElement!.textContent).toBe("Pillar");
  await userEvent.keyboard("{Enter}");
  await tick();
  expect(seen).toEqual(["Pillar"]);
  expect(more(el).getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(more(el));
});

test("added items are counted and reconnecting keeps one button and menu", async () => {
  const el = await make(600, 'max="2"');
  el.append(Object.assign(document.createElement("span"), { textContent: "Token" }));
  await expect.poll(() => more(el).textContent).toBe("+4");
  el.remove();
  document.body.append(el);
  await tick();
  expect(el.querySelectorAll('[data-fp-part="more"]').length).toBe(1);
  expect(el.querySelectorAll('[data-fp-part="menu"]').length).toBe(1);
});
