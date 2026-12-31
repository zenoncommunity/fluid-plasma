import { expect, test } from "vitest";

import "@znn/fp-icons";

import { resolved, tick } from "./styles.ts";

import { FpStatTile } from "../src/components/stat-tile.ts";
FpStatTile.define();

async function make(attributes: string): Promise<FpStatTile> {
  document.body.innerHTML = `<fp-stat-tile label="Height" ${attributes}></fp-stat-tile>`;
  await tick();
  return document.querySelector("fp-stat-tile")!;
}

const text = (el: Element, part: string): string | undefined =>
  el.querySelector(`[data-fp-part="${part}"]`)?.textContent ?? undefined;

test("each trend pairs an icon and a token color", async () => {
  for (const [trend, icon, token] of [
    ["up", "arrow-up", "--fp-ink-success"],
    ["down", "arrow-down", "--fp-ink-error"],
    ["flat", "minus", "--fp-ink-text"],
  ]) {
    const el = await make(`value="9" trend="${trend}" change="x" source="Node"`);
    const change = el.querySelector('[data-fp-part="change"]')!;
    expect(change.querySelector("fp-icon")!.getAttribute("name")).toBe(icon);
    expect(getComputedStyle(change).color).toBe(resolved("color", `var(${token})`));
    expect(el.lastElementChild!.textContent).toBe("Node");
  }
  const none = await make('value="9"');
  expect(none.querySelector('[data-fp-part="change"]')).toBeNull();
});

test("loading and unavailable replace the value and recover", async () => {
  const el = await make('value="9" loading note="Node did not answer"');
  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(el.querySelector('[data-fp-part="bone"]')).toBeTruthy();
  expect(text(el, "value")).toBeUndefined();
  el.loading = false;
  el.unavailable = true;
  await tick();
  expect(text(el, "missing")).toBe("Unavailable");
  expect(text(el, "note")).toBe("Node did not answer");
  el.unavailable = false;
  await tick();
  expect(text(el, "value")).toBe("9");
  expect(el.querySelectorAll('[data-fp-part="label"]').length).toBe(1);
});

test("the tile is a 240px ink panel named by its label", async () => {
  const el = await make('value="9"');
  expect(el.getAttribute("role")).toBe("group");
  expect(el.getAttribute("aria-label")).toBe("Height");
  expect(el.getBoundingClientRect().width).toBe(240);
  expect(getComputedStyle(el).borderTopWidth).toBe("0px");
  expect(getComputedStyle(el).borderTopLeftRadius).toBe("24px");
});

test("moving the tile keeps one set of parts", async () => {
  const el = await make('value="9" trend="up" change="x" source="Node"');
  const box = document.createElement("div");
  document.body.append(box);
  box.append(el);
  await tick();
  for (const part of ["label", "value", "change"]) {
    expect(el.querySelectorAll(`[data-fp-part="${part}"]`).length).toBe(1);
  }
  expect(el.querySelectorAll("fp-icon").length).toBe(1);
  expect(text(el, "value")).toBe("9");
});
