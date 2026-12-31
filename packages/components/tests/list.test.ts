import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { reducedMotion, tick } from "./styles.ts";

import { FpList, FpListItem } from "../src/components/list.ts";
FpListItem.define();
FpList.define();

async function make(markup: string): Promise<FpList> {
  document.body.innerHTML = markup;
  await tick();
  return document.querySelector("fp-list")!;
}

test("rows carry their parts in order with board heights", async () => {
  const el = await make(`<fp-list heading="Recent">
    <fp-list-item label="Alpha" detail="z1" value="1 ZNN" initials="AK" selected></fp-list-item>
    <fp-list-item label="Beta" icon="cube"></fp-list-item>
  </fp-list>`);
  const [first, second] = el.querySelectorAll("fp-list-item");
  const parts = [...first!.querySelector("button")!.children].map((node) =>
    node.getAttribute("data-fp-part"),
  );
  expect(parts).toEqual(["avatar", "words", "value", "check"]);
  expect(first!.querySelector("button")!.getAttribute("aria-current")).toBe("true");
  expect(first!.querySelector("button")!.getBoundingClientRect().height).toBe(56);
  expect(second!.querySelector("button")!.getBoundingClientRect().height).toBe(44);
  expect(el.getAttribute("role")).toBe("list");
  expect(el.getAttribute("aria-label")).toBe("Recent");
  expect(second!.getAttribute("role")).toBe("listitem");
});

test("activation reports the label, disabled rows stay silent", async () => {
  const el = await make(`<fp-list>
    <fp-list-item label="Alpha"></fp-list-item>
    <fp-list-item label="Beta" disabled></fp-list-item>
  </fp-list>`);
  const seen: string[] = [];
  el.addEventListener("list-select", (event) => seen.push((event as CustomEvent).detail.value));
  const buttons = el.querySelectorAll("button");
  buttons[0]!.focus();
  await userEvent.keyboard("{Enter}");
  expect(buttons[1]!.disabled).toBe(true);
  buttons[1]!.click();
  expect(seen).toEqual(["Alpha"]);
});

test("loading and empty states, and rows added later", async () => {
  const el = await make("<fp-list></fp-list>");
  expect(el.querySelector('[data-fp-part="empty"]')!.textContent).toBe("No items yet");
  el.loading = true;
  await tick();
  expect(el.querySelectorAll('[data-fp-part="bones"] > span').length).toBe(3);
  expect(el.querySelector('[data-fp-part="empty"]')).toBeNull();
  el.loading = false;
  const item = document.createElement("fp-list-item");
  item.setAttribute("label", "Late");
  el.append(item);
  await tick();
  expect(el.querySelector('[data-fp-part="empty"]')).toBeNull();
  expect(el.querySelector('[data-fp-part="bones"]')).toBeNull();
});

test("a link row is an anchor, text content names it, and reconnect is stable", async () => {
  await reducedMotion("reduce");
  const el = await make('<fp-list><fp-list-item href="/a">Alpha</fp-list-item></fp-list>');
  el.remove();
  document.body.append(el);
  await tick();
  const links = el.querySelectorAll("a");
  expect(links.length).toBe(1);
  expect(links[0]!.textContent).toBe("Alpha");
  expect(getComputedStyle(links[0]!).transitionDuration).toBe("0s");
  await reducedMotion("no-preference");
});
