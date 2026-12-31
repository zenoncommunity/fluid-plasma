import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpHoverCard } from "../src/components/hover-card.ts";
import { FpInfoTip } from "../src/components/info-tip.ts";
import { FpPopover } from "../src/components/popover.ts";

FpPopover.define();
FpInfoTip.define();
FpHoverCard.define();

const POPOVER = `<fp-popover heading="Plasma"><button slot="trigger">Details</button><p>Pays for your transactions.</p><a href="#fusing">Fusing</a></fp-popover>`;
const CARD = `<fp-hover-card><a slot="trigger" href="#z1">z1qzal6</a><strong>Pillar Alpha</strong><button type="button">Send</button></fp-hover-card>`;

const panel = (el: Element): HTMLElement => el.querySelector('[data-fp-part="panel"]')!;
const layer = (el: Element): HTMLElement => el.querySelector('[data-fp-part="layer"]')!;
const trigger = (el: Element): HTMLElement =>
  el.querySelector('[slot="trigger"], [data-fp-part="trigger"]')!;
const pointer = (node: Element, type: "pointerover" | "pointerout", related?: Element): void => {
  node.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      pointerType: "mouse",
      relatedTarget: related ?? document.body,
    }),
  );
};

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("popover is a labelled dialog wired to its trigger", async () => {
  const el = await mount<FpPopover>(POPOVER);
  expect(panel(el).getAttribute("role")).toBe("dialog");
  const title = el.querySelector('[data-fp-part="title"]')!;
  expect(panel(el).getAttribute("aria-labelledby")).toBe(title.id);
  expect(trigger(el).getAttribute("aria-controls")).toBe(panel(el).id);
  expect(trigger(el).getAttribute("aria-expanded")).toBe("false");
  expect(layer(el).matches(":popover-open")).toBe(false);
});

test("popover opens below, moves focus from the keyboard and returns it on Escape", async () => {
  const el = await mount<FpPopover>(POPOVER);
  const toggles = vi.fn();
  el.addEventListener("popover-toggle", toggles);
  trigger(el).focus();
  await userEvent.keyboard("[Enter]");
  await until(() => document.activeElement?.textContent === "Fusing");
  expect(layer(el).matches(":popover-open")).toBe(true);
  expect(layer(el).dataset.side).toBe("bottom");
  expect(panel(el).getBoundingClientRect().top).toBeGreaterThan(
    trigger(el).getBoundingClientRect().bottom,
  );
  expect(getComputedStyle(panel(el)).width).toBe("260px");
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
  expect(document.activeElement).toBe(trigger(el));
  expect(toggles).toHaveBeenCalledTimes(2);
});

test("popover closes on an outside press and from its close button", async () => {
  const el = await mount<FpPopover>(POPOVER);
  el.show();
  await tick();
  document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  expect(el.open).toBe(false);
  el.show();
  await tick();
  el.querySelector<HTMLButtonElement>('[data-fp-part="close"]')!.click();
  expect(el.open).toBe(false);
  expect(document.activeElement).toBe(trigger(el));
});

test("beside its trigger the popover shows a still drop", async () => {
  await moving();
  const el = await mount<FpPopover>(POPOVER);
  el.placement = "right";
  el.show();
  await tick();
  expect(layer(el).dataset.side).toBe("right");
  expect(el.querySelector("canvas")).toBeNull();
  expect(getComputedStyle(el.querySelector('[data-fp-part="pointer"]')!).display).not.toBe("none");
});

test("popover pours with motion and cleans up when removed while open", async () => {
  await moving();
  const el = await mount<FpPopover>(POPOVER);
  el.show();
  await tick();
  expect(["true", "false"]).toContain(layer(el).dataset.liquid);
  el.remove();
  expect(el.querySelector("canvas")).toBeNull();
});

test("info tip opens on tap and keeps its note described", async () => {
  const el = await mount<FpInfoTip>(
    `<fp-info-tip>Plasma pays for transactions. <a href="#fusing">How fusing works</a></fp-info-tip>`,
  );
  const button = trigger(el);
  expect(button.getAttribute("aria-label")).toBe("More information");
  expect(button.getAttribute("aria-describedby")).toBe(panel(el).id);
  expect(panel(el).getAttribute("role")).toBe("group");
  expect(getComputedStyle(button).width).toBe("28px");
  await userEvent.click(button);
  await tick();
  expect([el.open, button.getAttribute("aria-expanded")]).toEqual([true, "true"]);
  expect(getComputedStyle(panel(el)).width).toBe("240px");
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
});

test("a disabled info tip stays shut", async () => {
  const el = await mount<FpInfoTip>(`<fp-info-tip size="s" disabled>Note</fp-info-tip>`);
  expect(getComputedStyle(trigger(el)).width).toBe("22px");
  el.show();
  expect(el.open).toBe(false);
});

test("hover card waits, stays while the pointer crosses into it, then leaves", async () => {
  const el = await mount<FpHoverCard>(CARD);
  el.openDelay = 40;
  el.closeDelay = 60;
  pointer(trigger(el), "pointerover");
  expect(el.open).toBe(false);
  await until(() => el.open);
  pointer(trigger(el), "pointerout");
  pointer(panel(el), "pointerover");
  await new Promise((resolve) => setTimeout(resolve, 120));
  expect(el.open).toBe(true);
  pointer(panel(el), "pointerout");
  await until(() => !el.open);
});

test("hover card bridges the gap and opens on keyboard focus", async () => {
  const el = await mount<FpHoverCard>(CARD);
  el.closeDelay = 20;
  await userEvent.tab();
  await until(() => el.open);
  const bridge = getComputedStyle(panel(el), "::before");
  expect(bridge.content).toBe('""');
  expect(parseFloat(bridge.height)).toBeGreaterThanOrEqual(15);
  await userEvent.tab();
  expect(document.activeElement?.textContent).toBe("Send");
  expect(el.open).toBe(true);
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
});

test("hover card shows placeholder lines while loading", async () => {
  const el = await mount<FpHoverCard>(CARD);
  el.loading = true;
  el.show();
  await tick();
  expect(el.querySelectorAll('[data-fp-part="loading"] > span')).toHaveLength(3);
  expect(el.querySelector<HTMLElement>('[data-fp-part="body"]')!.hidden).toBe(true);
  el.loading = false;
  await tick();
  expect(el.querySelector('[data-fp-part="loading"]')).toBeNull();
});
