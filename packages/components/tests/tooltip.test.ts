import { expect, test } from "vitest";

import "../../css/theme-plasma.css";
import { FpIconButton } from "../src/components/icon-button.ts";
import { FpTooltip } from "../src/components/tooltip.ts";

FpTooltip.define();

const POPOVER_SUPPORTED = typeof HTMLElement.prototype.showPopover === "function";

function makeTooltip(attrs: Record<string, string> = {}, content = "Hint text"): FpTooltip {
  const el = document.createElement("fp-tooltip") as FpTooltip;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  const trigger = document.createElement("button");
  trigger.textContent = "Trigger";
  el.appendChild(trigger);
  el.setAttribute("content", content);
  document.body.appendChild(el);
  return el;
}

async function settled(el: FpTooltip) {
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

function tip(el: FpTooltip) {
  return el.shadowRoot!.querySelector<HTMLDivElement>("[data-fp-part='tooltip']")!;
}

function trigger(el: FpTooltip) {
  return el.triggerElement!;
}

test("renders trigger slot, tip surface, arrow, and aria-describedby wiring", async () => {
  const el = makeTooltip();
  await settled(el);
  expect(el.shadowRoot!.querySelector(".arrow")).toBeTruthy();
  const describedBy = trigger(el).getAttribute("aria-describedby") ?? "";
  expect(document.getElementById(describedBy)?.textContent).toBe("Hint text");
  expect(tip(el).getAttribute("data-fp-part")).toBe("tooltip");
});

test("hover shows after openDelay, leave hides immediately", async () => {
  const el = makeTooltip();
  await settled(el);
  const shown: boolean[] = [];
  el.addEventListener("show", () => shown.push(true));
  el.addEventListener("hide", () => shown.push(false));
  trigger(el).dispatchEvent(new PointerEvent("pointerenter", { bubbles: true, composed: true }));
  expect(el.open).toBe(false);
  await new Promise((resolve) => setTimeout(resolve, 200));
  await settled(el);
  expect(el.open).toBe(true);
  if (POPOVER_SUPPORTED) expect(tip(el).matches(":popover-open")).toBe(true);
  trigger(el).dispatchEvent(new PointerEvent("pointerleave", { bubbles: true, composed: true }));
  await settled(el);
  expect(el.open).toBe(false);
  expect(shown).toEqual([true, false]);
});

test("focus shows after openDelay, blur hides immediately", async () => {
  const el = makeTooltip();
  await settled(el);
  trigger(el).focus();
  trigger(el).dispatchEvent(new Event("focusin", { bubbles: true, composed: true }));
  await new Promise((resolve) => setTimeout(resolve, 200));
  await settled(el);
  expect(el.open).toBe(true);
  trigger(el).dispatchEvent(new Event("focusout", { bubbles: true, composed: true }));
  await settled(el);
  expect(el.open).toBe(false);
});

test("skip-delay window shows immediately after a recent hide", async () => {
  const el = makeTooltip();
  await settled(el);
  trigger(el).dispatchEvent(new PointerEvent("pointerenter", { bubbles: true, composed: true }));
  await new Promise((resolve) => setTimeout(resolve, 200));
  await settled(el);
  trigger(el).dispatchEvent(new PointerEvent("pointerleave", { bubbles: true, composed: true }));
  await settled(el);
  trigger(el).dispatchEvent(new PointerEvent("pointerenter", { bubbles: true, composed: true }));
  expect(el.open).toBe(true);
  await settled(el);
});

test("Escape dismisses an open tooltip", async () => {
  const el = makeTooltip();
  await settled(el);
  el.show({ immediate: true });
  await settled(el);
  expect(el.open).toBe(true);
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await settled(el);
  expect(el.open).toBe(false);
});

test("placement attribute drives data-placement and tip sits above trigger", async () => {
  const el = makeTooltip({ placement: "bottom-end" });
  await settled(el);
  el.show({ immediate: true });
  await settled(el);
  expect(tip(el).dataset.placement).toBe("bottom-end");
  const triggerRect = trigger(el).getBoundingClientRect();
  const tipRect = tip(el).getBoundingClientRect();
  expect(tipRect.top).toBeGreaterThanOrEqual(triggerRect.bottom - 1);
  expect(Math.abs(tipRect.right - triggerRect.right)).toBeLessThanOrEqual(1);
});

test("collision flips placement near the viewport top", async () => {
  const el = makeTooltip();
  const spacer = document.createElement("div");
  spacer.style.height = "16px";
  document.body.prepend(spacer);
  await settled(el);
  el.show({ immediate: true });
  await settled(el);
  expect((tip(el).dataset.placement ?? "").startsWith("bottom")).toBe(true);
  expect(tip(el).getBoundingClientRect().top).toBeGreaterThanOrEqual(
    trigger(el).getBoundingClientRect().bottom - 1,
  );
  spacer.remove();
});

test("the drop hides when arrow=false and reduced motion collapses the transition tokens", async () => {
  const el = makeTooltip();
  el.arrow = false;
  await settled(el);
  expect(getComputedStyle(el.shadowRoot!.querySelector(".arrow")!).display).toBe("none");
  const css = el.shadowRoot!.querySelector("style")!.textContent ?? "";
  expect(css).toContain("opacity var(--fp-motion-fast)");
  expect(css).not.toMatch(/transition:[^;]*\d+m?s\b/);
  const reduced = Array.from(document.styleSheets)
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule)
    .filter((rule) => rule.media.mediaText.includes("prefers-reduced-motion: reduce"))
    .map((rule) => rule.cssText)
    .join("\n");
  expect(reduced).toContain("--fp-motion-fast: 1ms");
});

test("the description follows later content changes", async () => {
  const el = makeTooltip();
  await settled(el);
  el.content = "Changed hint";
  await settled(el);
  const describedBy = trigger(el).getAttribute("aria-describedby") ?? "";
  expect(document.getElementById(describedBy)?.textContent).toBe("Changed hint");
});

test("disabled tooltip ignores show and content slot renders rich content", async () => {
  const el = makeTooltip({ disabled: "" });
  await settled(el);
  el.show({ immediate: true });
  await settled(el);
  expect(el.open).toBe(false);
  const rich = document.createElement("em");
  rich.textContent = "Rich";
  rich.slot = "content";
  el.appendChild(rich);
  await settled(el);
  const assigned = el
    .shadowRoot!.querySelector<HTMLSlotElement>("slot[name='content']")!
    .assignedElements();
  expect(assigned).toContain(rich);
});

test("the pointer is a hanging drop on a borderless ink bubble", async () => {
  const el = makeTooltip();
  await settled(el);
  el.show({ immediate: true });
  await settled(el);
  const bubble = tip(el).querySelector<HTMLElement>(".bubble")!;
  expect(getComputedStyle(bubble).borderTopWidth).toBe("0px");
  expect(tip(el).querySelectorAll("svg.arrow path").length).toBe(2);
  expect(getComputedStyle(tip(el)).borderTopWidth).toBe("0px");
});

test("below its trigger the bubble falls in as a drop and leaves the trigger alone", async () => {
  const el = makeTooltip({ placement: "bottom" });
  await settled(el);
  el.show({ immediate: true });
  await settled(el);
  expect(trigger(el).getAttribute("data-fp-motion")).toBe("drop-popover");
  expect(trigger(el).hasAttribute("aria-expanded")).toBe(false);
  expect(trigger(el).classList.contains("fp-focus-ring")).toBe(false);
  el.hide({ immediate: true });
  await settled(el);
  await expect.poll(() => tip(el).querySelector("canvas")).toBeNull();
  expect(trigger(el).hasAttribute("data-fp-motion")).toBe(false);
});

test("a detached tooltip settles instead of re-appending its description", async () => {
  const el = makeTooltip();
  await el.updateComplete;
  el.remove();
  let appends = 0;
  const append = el.append.bind(el);
  el.append = (...nodes) => {
    if (++appends < 20) append(...nodes);
  };
  el.append(document.createTextNode(" "));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(appends).toBe(1);
});

test("the description survives a trigger button re-rendering", async () => {
  FpIconButton.define();
  const el = document.createElement("fp-tooltip") as FpTooltip;
  el.content = "Dark mode";
  const button = document.createElement("fp-icon-button") as FpIconButton;
  button.label = "Dark mode";
  button.icon = "moon";
  el.append(button);
  document.body.append(el);
  await el.updateComplete;
  await button.updateComplete;
  const native = () => button.querySelector("button")!;
  const id = native().getAttribute("aria-describedby");
  expect(id).toBeTruthy();
  button.icon = "sun";
  await button.updateComplete;
  expect(native().getAttribute("aria-describedby")).toBe(id);
});

test("hover then focus then leave leaves no timer that reopens it", async () => {
  await new Promise((resolve) => setTimeout(resolve, 400));
  const el = makeTooltip();
  await el.updateComplete;
  el.openDelay = 50;
  el.show();
  el.show();
  el.hide({ immediate: true });
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(el.open).toBe(false);
});
