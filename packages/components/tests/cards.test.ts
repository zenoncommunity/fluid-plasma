import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpAssetCard, FpAssetCardStack } from "../src/components/asset-card.ts";
import { FpCarousel } from "../src/components/carousel.ts";
import { FpChoiceCard, FpSelectableCardGroup } from "../src/components/choice-card.ts";
import { FpCollapsible } from "../src/components/collapsible.ts";

FpChoiceCard.define();
FpSelectableCardGroup.define();
FpAssetCard.define();
FpAssetCardStack.define();
FpCollapsible.define();
FpCarousel.define();

const inputs = (el: Element): HTMLInputElement[] => [...el.querySelectorAll("input")];
const cards = (type: string, attributes = ""): string =>
  `<form><fp-selectable-card-group label="Source" name="s" type="${type}" ${attributes}>
    <fp-choice-card value="a" heading="Fuse QSR" description="No fees"></fp-choice-card>
    <fp-choice-card value="b" heading="Proof of work"></fp-choice-card>
    <fp-choice-card value="c" heading="Later" disabled></fp-choice-card>
  </fp-selectable-card-group></form>`;
const STACK = `<div style="width: 420px"><fp-asset-card-stack label="ZNN">
  <fp-asset-card amount="1,250" symbol="ZNN" detail="Available"></fp-asset-card>
  <fp-asset-card heading="Staked" amount="500" symbol="ZNN"></fp-asset-card>
</fp-asset-card-stack></div>`;
const CAROUSEL = `<div style="width: 420px"><fp-carousel label="Pillars">
  ${["A", "B", "C", "D", "E"].map((n) => `<div style="height: 80px">${n}<a href="#${n}">${n}</a></div>`).join("")}
</fp-carousel></div>`;

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("radio cards form one named radio group", async () => {
  const form = await mount<HTMLFormElement>(cards("radio", "required"));
  const group = form.querySelector<FpSelectableCardGroup>("fp-selectable-card-group")!;
  await tick();
  expect(group.getAttribute("role")).toBe("radiogroup");
  expect(inputs(group).map((i) => [i.type, i.name])).toEqual(Array(3).fill(["radio", "s"]));
  expect(form.checkValidity()).toBe(false);
  inputs(group)[0]!.focus();
  await userEvent.keyboard("[Space]");
  await userEvent.keyboard("[ArrowDown]");
  expect(group.values).toEqual(["b"]);
  expect(new FormData(form).getAll("s")).toEqual(["b"]);
  expect(form.checkValidity()).toBe(true);
});

test("checkbox cards rove with arrows and require at least one", async () => {
  const form = await mount<HTMLFormElement>(cards("checkbox", "required"));
  const group = form.querySelector<FpSelectableCardGroup>("fp-selectable-card-group")!;
  await tick();
  const [a, b, c] = inputs(group);
  expect(group.getAttribute("role")).toBe("group");
  expect([a!.tabIndex, b!.tabIndex, c!.tabIndex]).toEqual([0, -1, -1]);
  expect(form.checkValidity()).toBe(false);
  a!.focus();
  await userEvent.keyboard("[ArrowDown]");
  expect(document.activeElement).toBe(b);
  await userEvent.keyboard("[Space]");
  await tick();
  expect(group.values).toEqual(["b"]);
  expect(form.checkValidity()).toBe(true);
  expect(c!.disabled).toBe(true);
});

test("choice cards have no border and group errors are announced", async () => {
  const form = await mount<HTMLFormElement>(cards("radio", 'error="Choose a source"'));
  const group = form.querySelector("fp-selectable-card-group")!;
  await tick();
  expect(group.getAttribute("aria-invalid")).toBe("true");
  expect(group.querySelector('[data-fp-part="message"]')!.textContent).toBe("Choose a source");
  expect(getComputedStyle(group.querySelector("label")!).borderTopWidth).toBe("0px");
});

test("asset card stack links the cards, detaches on Enter and unlinks", async () => {
  await moving();
  const frame = await mount<HTMLElement>(STACK);
  const stack = frame.querySelector<FpAssetCardStack>("fp-asset-card-stack")!;
  await until(() => stack.getAttribute("data-fp-motion") === "card-stack");
  const [first] = stack.querySelectorAll<FpAssetCard>("fp-asset-card");
  expect(first!.getAttribute("role")).toBe("button");
  expect(first!.tabIndex).toBe(0);
  first!.focus();
  await userEvent.keyboard("[Enter]");
  expect(stack.pulled).toBe(0);
  expect(first!.getAttribute("aria-pressed")).toBe("true");
  stack.remove();
  expect(stack.querySelector("svg")).toBeNull();
  expect(first!.hasAttribute("role")).toBe(false);
});

test("asset card stack rebuilds once when a card is added", async () => {
  const frame = await mount<HTMLElement>(STACK);
  const stack = frame.querySelector<FpAssetCardStack>("fp-asset-card-stack")!;
  await tick();
  const card = document.createElement("fp-asset-card");
  card.setAttribute("amount", "25");
  stack.append(card);
  await until(() => card.getAttribute("role") === "button");
  expect(stack.querySelectorAll(":scope > svg")).toHaveLength(1);
});

test("a lone asset card can be focused to read its detail", async () => {
  const el = await mount<FpAssetCard>(
    `<fp-asset-card amount="1,250" symbol="ZNN" detail="Staked 500"></fp-asset-card>`,
  );
  expect(el.tabIndex).toBe(0);
  el.focus();
  expect(getComputedStyle(el.querySelector('[data-fp-part="more"]')!).opacity).toBe("1");
});

test("collapsible wires its trigger to a region and toggles", async () => {
  const el = await mount<FpCollapsible>(
    `<fp-collapsible heading="Raw data"><a href="#x">height</a></fp-collapsible>`,
  );
  const trigger = el.querySelector("button")!;
  const region = el.querySelector<HTMLElement>('[role="region"]')!;
  const toggles = vi.fn();
  el.addEventListener("toggle", toggles);
  expect(trigger.getAttribute("aria-controls")).toBe(region.id);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(region.inert).toBe(true);
  expect(getComputedStyle(region).transitionDuration).toBe("0s");
  trigger.focus();
  await userEvent.keyboard("[Enter]");
  expect(el.open).toBe(true);
  expect(region.inert).toBe(false);
  expect(toggles).toHaveBeenCalledTimes(1);
  el.disabled = true;
  await tick();
  trigger.click();
  expect(el.open).toBe(true);
});

test("carousel steps with buttons, keys and bars, never dots", async () => {
  const frame = await mount<HTMLElement>(CAROUSEL);
  const el = frame.querySelector<FpCarousel>("fp-carousel")!;
  await tick();
  const previous = el.querySelector<HTMLButtonElement>('[data-fp-part="previous"]')!;
  const next = el.querySelector<HTMLButtonElement>('[data-fp-part="next"]')!;
  const track = el.querySelector<HTMLElement>('[data-fp-part="track"]')!;
  expect(el.getAttribute("aria-roledescription")).toBe("carousel");
  expect(previous.disabled).toBe(true);
  next.click();
  expect(el.index).toBe(1);
  expect(track.style.transform).toBe("translateX(-192px)");
  el.querySelector<HTMLElement>('[data-fp-part="rail"]')!.focus();
  await userEvent.keyboard("[End]");
  expect(el.index).toBe(el.positions - 1);
  expect(next.disabled).toBe(true);
  const mark = el.querySelector<HTMLElement>('[data-fp-part="marks"] button')!;
  const bar = getComputedStyle(mark, "::before");
  expect(parseFloat(bar.width)).toBeGreaterThanOrEqual(parseFloat(bar.height) * 3);
  mark.click();
  expect(el.index).toBe(0);
});

test("carousel throws on drag, swallows the click and keeps still on disconnect", async () => {
  await moving();
  const frame = await mount<HTMLElement>(CAROUSEL);
  const el = frame.querySelector<FpCarousel>("fp-carousel")!;
  await tick();
  const rail = el.querySelector<HTMLElement>('[data-fp-part="rail"]')!;
  const track = el.querySelector<HTMLElement>('[data-fp-part="track"]')!;
  const send = (type: string, x: number): void => {
    rail.dispatchEvent(
      new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x }),
    );
  };
  send("pointerdown", 300);
  send("pointermove", 200);
  send("pointermove", 80);
  send("pointerup", 80);
  expect(el.index).toBeGreaterThan(0);
  const link = el.querySelector("a")!;
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  link.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
  el.remove();
  const held = track.style.transform;
  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(track.style.transform).toBe(held);
});
