import { expect, test } from "vitest";

import "@znn/fp-icons";

import { FpFreshnessLine } from "../src/components/freshness-line.ts";
import { FpMeter } from "../src/components/meter.ts";
import { FpProgressBar } from "../src/components/progress-bar.ts";
import { FpProgressSteps, FpStep } from "../src/components/progress-steps.ts";
import type { FpSpinner } from "../src/components/spinner.ts";
import { reducedMotion, resolved, tick } from "./styles.ts";

FpFreshnessLine.define();
FpMeter.define();
FpProgressBar.define();
FpStep.define();
FpProgressSteps.define();

async function mount<T extends Element>(markup: string): Promise<T> {
  document.body.innerHTML = markup;
  await tick();
  return document.body.firstElementChild as T;
}

const part = (el: Element, name: string): HTMLElement | null =>
  el.querySelector(`[data-fp-part="${name}"]`);

test("meter reports its reading and state", async () => {
  const el = await mount<FpMeter>('<fp-meter label="Plasma" value="63"></fp-meter>');
  expect(el.getAttribute("role")).toBe("meter");
  expect(el.getAttribute("aria-valuenow")).toBe("63");
  expect(el.getAttribute("aria-valuemin")).toBe("0");
  expect(el.getAttribute("aria-valuemax")).toBe("100");
  expect(el.getAttribute("aria-valuetext")).toBe("63 of 100");
  for (const [value, state] of [
    [8, "low"],
    [100, "full"],
    [0, "empty"],
    [50, "normal"],
  ] as const) {
    el.value = value;
    await tick();
    expect(el.dataset.state).toBe(state);
  }
  el.value = 8;
  await tick();
  expect(getComputedStyle(part(el, "fill")!).backgroundColor).toBe(
    resolved("background-color", "var(--fp-status-warning)"),
  );
});

test("a meter without a reading is a named group", async () => {
  const el = await mount<FpMeter>('<fp-meter label="Plasma" value="63" loading></fp-meter>');
  expect(el.getAttribute("role")).toBe("group");
  expect(el.getAttribute("aria-label")).toBe("Plasma: Loading");
  expect(el.getAttribute("aria-valuenow")).toBeNull();
  el.loading = false;
  el.unavailable = true;
  await tick();
  expect(el.dataset.state).toBe("unavailable");
  expect(part(el, "reading")!.textContent).toBe("Unavailable");
});

test("the bolt fills from the bottom and keeps meter semantics", async () => {
  const el = await mount<FpMeter>(
    '<fp-meter appearance="bolt" label="Plasma" value="50"></fp-meter>',
  );
  expect(el.getAttribute("role")).toBe("meter");
  expect(el.getAttribute("aria-valuetext")).toBe("50 of 100");
  expect(part(el, "reading")!.textContent).toBe("50 of 100");
  expect(part(el, "track")).toBeNull();
  const lit = () => part(el, "lit-face")!;
  const height = () => Number(lit().getAttribute("height"));
  const half = height();
  expect(lit().querySelectorAll("path")).toHaveLength(1);
  el.value = 100;
  await tick();
  expect(height()).toBeGreaterThan(half);
  el.value = 0;
  await tick();
  expect(lit().querySelectorAll("path")).toHaveLength(0);
  el.value = 8;
  await tick();
  expect(el.dataset.state).toBe("low");
  expect(getComputedStyle(lit().querySelector("path")!).fill).toBe(
    resolved("color", "var(--fp-status-warning)"),
  );
  el.unavailable = true;
  await tick();
  expect(el.getAttribute("role")).toBe("group");
  expect(lit().querySelectorAll("path")).toHaveLength(0);
  el.unavailable = false;
  el.appearance = "track";
  await tick();
  expect(el.querySelector(":scope > svg")).toBeNull();
  expect(part(el, "track")).not.toBeNull();
});

test("progress bar mounts the liquid controller and reports progress", async () => {
  await reducedMotion("no-preference");
  const el = await mount<FpProgressBar>(
    '<fp-progress-bar label="Syncing" value="40"></fp-progress-bar>',
  );
  expect(el.getAttribute("role")).toBe("progressbar");
  expect(el.getAttribute("aria-valuenow")).toBe("40");
  expect(el.dataset.state).toBe("running");
  const canvas = el.querySelector("canvas")!;
  expect(canvas.getAttribute("data-fp-motion")).toBe("liquid-progress");
  el.value = 100;
  await tick();
  expect(el.querySelector("canvas")).toBe(canvas);
  expect(el.dataset.state).toBe("complete");
  expect(part(el, "percent")!.textContent).toBe("100%");
  el.indeterminate = true;
  await tick();
  expect(el.getAttribute("aria-valuenow")).toBeNull();
  expect(part(el, "percent")!.textContent).toBe("");
});

test("paused, failed and reduced motion draw a still fill", async () => {
  await reducedMotion("no-preference");
  const el = await mount<FpProgressBar>('<fp-progress-bar value="40"></fp-progress-bar>');
  el.status = "failed";
  await tick();
  expect(el.querySelector("canvas")).toBeNull();
  expect(part(el, "fill")!.style.inlineSize).toBe("40%");
  expect(getComputedStyle(part(el, "fill")!).backgroundColor).toBe(
    resolved("background-color", "var(--fp-status-error)"),
  );
  el.status = "";
  await tick();
  expect(el.querySelector("canvas")).toBeTruthy();
  expect(part(el, "fill")).toBeNull();
  await reducedMotion("reduce");
  await expect.poll(() => el.querySelector("canvas")).toBeNull();
  expect(part(el, "fill")!.style.inlineSize).toBe("40%");
  await reducedMotion("no-preference");
});

test("progress bar releases its canvas when removed and remounts when returned", async () => {
  await reducedMotion("no-preference");
  const el = await mount<FpProgressBar>('<fp-progress-bar value="40" size="s"></fp-progress-bar>');
  el.remove();
  expect(el.querySelector("canvas")).toBeNull();
  document.body.append(el);
  await tick();
  expect(el.querySelectorAll("canvas").length).toBe(1);
  expect(part(el, "track")!.getBoundingClientRect().height).toBe(10);
});

const STEPS =
  '<fp-step label="Sign"></fp-step><fp-step label="Publish"></fp-step><fp-step label="Confirm"></fp-step>';

test("current derives each step state and marks the running one", async () => {
  const el = await mount<FpProgressSteps>(
    `<fp-progress-steps current="1">${STEPS}</fp-progress-steps>`,
  );
  const states = (): (string | null)[] =>
    [...el.querySelectorAll("fp-step")].map((step) => step.getAttribute("state"));
  expect(el.getAttribute("role")).toBe("list");
  expect(states()).toEqual(["done", "current", "pending"]);
  const second = el.querySelectorAll("fp-step")[1];
  expect(second.getAttribute("role")).toBe("listitem");
  expect(second.getAttribute("aria-current")).toBe("step");
  el.failed = true;
  await tick();
  expect(states()).toEqual(["done", "failed", "pending"]);
  expect(part(second, "glyph")!.getAttribute("name")).toBe("x");
  expect(second.getAttribute("aria-current")).toBeNull();
  el.current = 3;
  await tick();
  expect(states()).toEqual(["done", "done", "done"]);
});

test("steps keep authored states, read text content and stack vertically", async () => {
  const el = await mount<FpProgressSteps>(
    '<fp-progress-steps orientation="vertical"><fp-step state="done">Sign</fp-step><fp-step>Publish</fp-step></fp-progress-steps>',
  );
  const [first, second] = el.querySelectorAll("fp-step");
  expect(part(first, "name")!.textContent).toBe("Sign");
  expect(part(first, "spoken")!.textContent).toBe(", done");
  expect(second.getAttribute("state")).toBe("pending");
  expect(getComputedStyle(el).flexDirection).toBe("column");
  el.append(first);
  await tick();
  expect(first.querySelectorAll('[data-fp-part="name"]').length).toBe(1);
});

test("progress steps supports indicator modes, status glyphs, optional and disabled", async () => {
  const el = await mount<FpProgressSteps>(
    `<fp-progress-steps current="2" interactive collapse="none">
      <fp-step label="Verify" status="success"></fp-step>
      <fp-step label="Check" status="warning"></fp-step>
      <fp-step label="Sign" status="error"></fp-step>
      <fp-step label="Memo" optional disabled></fp-step>
      <fp-step label="Custom" icon="rocket-launch"></fp-step>
    </fp-progress-steps>`,
  );
  const steps = [...el.querySelectorAll<FpStep>("fp-step")];
  expect(part(steps[0], "glyph")!.getAttribute("name")).toBe("check-circle");
  expect(part(steps[1], "glyph")!.getAttribute("name")).toBe("warning-circle");
  expect(part(steps[2], "blob")?.getAttribute("variant")).toBe("droplet");
  expect(part(steps[2], "glyph")).toBeNull();
  expect(part(steps[3], "optional")!.textContent).toBe("Optional");
  expect(steps[3].textContent).not.toMatch(/[·•]/);
  const disabledTrigger = part(steps[3], "trigger") as HTMLButtonElement;
  expect(disabledTrigger.getAttribute("aria-disabled")).toBe("true");
  expect(part(steps[4], "glyph")!.getAttribute("name")).toBe("rocket-launch");

  const selected: number[] = [];
  el.addEventListener("step-select", (event) => {
    selected.push((event as CustomEvent<{ index: number }>).detail.index);
  });
  disabledTrigger.click();
  await tick();
  expect(selected).toEqual([]);
  (part(steps[0], "trigger") as HTMLButtonElement).click();
  await tick();
  expect(selected).toEqual([0]);
  expect(el.current).toBe(0);

  el.indicator = "number";
  await tick();
  expect(part(steps[0], "number")!.textContent).toBe("1");
  el.indicator = "none";
  await tick();
  expect(part(steps[0], "indicator")).toBeNull();
});

test("on-track layout draws connectors, preserves content slot and animates only single advances", async () => {
  const el = await mount<FpProgressSteps>(
    `<fp-progress-steps layout="on-track" orientation="vertical" current="0">
      <fp-step label="Details" description="Fill form"><input slot="content" value="draft" /></fp-step>
      <fp-step label="Review"></fp-step>
      <fp-step label="Done"></fp-step>
    </fp-progress-steps>`,
  );
  const steps = [...el.querySelectorAll<FpStep>("fp-step")];
  expect(part(steps[0], "connector-before")).toBeTruthy();
  expect(part(steps[0], "connector-after")).toBeTruthy();
  expect(part(steps[0], "connector-content")).toBeTruthy();
  expect(steps[0].querySelector<HTMLInputElement>("input")!.value).toBe("draft");
  expect(steps[0].style.getPropertyValue("--fp-step-after-duration")).toBe("0ms");

  el.current = 1;
  await tick();
  expect(steps[0].style.getPropertyValue("--fp-step-after-duration")).not.toBe("0ms");
  expect(steps[1].style.getPropertyValue("--fp-step-before-duration")).not.toBe("0ms");
  expect(steps[0].querySelector<HTMLInputElement>("input")!.value).toBe("draft");

  el.current = 0;
  await tick();
  expect(steps[0].style.getPropertyValue("--fp-step-after-duration")).toBe("0ms");

  el.current = 2;
  await tick();
  expect(steps[2].style.getPropertyValue("--fp-step-before-duration")).toBe("0ms");
});

test("narrow horizontal stepper collapses into a compact summary and skips disabled steps", async () => {
  const wrap = await mount<HTMLDivElement>(
    `<div style="width:280px">
      <fp-progress-steps current="1" interactive>
        <fp-step label="One" description="First"></fp-step>
        <fp-step label="Two" description="Second"></fp-step>
        <fp-step label="Three" disabled></fp-step>
        <fp-step label="Four"></fp-step>
      </fp-progress-steps>
    </div>`,
  );
  const el = wrap.querySelector<FpProgressSteps>("fp-progress-steps")!;
  await expect.poll(() => el.hasAttribute("data-compact")).toBe(true);
  expect(part(el, "summary-label")!.textContent).toBe("Two");
  expect(part(el, "summary-description")!.textContent).toBe("Second");
  (part(el, "next") as HTMLButtonElement).click();
  await tick();
  expect(el.current).toBe(3);

  el.collapse = "label";
  await tick();
  expect(part(el, "prev")).toBeNull();
  expect(part(el, "next")).toBeNull();
  expect(part(el, "summary-label")!.textContent).toBe("Four");

  el.collapse = "bare";
  await tick();
  expect(part(el, "summary")).toBeNull();
});

test("liquid marker mounts on active step and cleans up on removal", async () => {
  const el = await mount<FpProgressSteps>(
    `<fp-progress-steps current="1" interactive>
      <fp-step label="Sign"></fp-step>
      <fp-step label="Publish"></fp-step>
      <fp-step label="Confirm"></fp-step>
    </fp-progress-steps>`,
  );
  await expect.poll(() => el.querySelector('[data-fp-part="liquid"]')).toBeTruthy();
  expect(el.hasAttribute("data-liquid")).toBe(true);
  el.current = 2;
  await tick();
  expect(el.querySelector('[data-fp-part="liquid"]')).toBeTruthy();
  el.remove();
  expect(el.querySelector('[data-fp-part="liquid"]')).toBeNull();
});

test("live freshness is a moving droplet and never a static dot", async () => {
  await reducedMotion("no-preference");
  const el = await mount<FpFreshnessLine>("<fp-freshness-line></fp-freshness-line>");
  for (const state of ["fresh", "refreshing"] as const) {
    el.state = state;
    await tick();
    const spinner = el.querySelector("fp-spinner") as FpSpinner;
    expect(spinner.getAttribute("variant")).toBe("droplet");
    await expect.poll(() => spinner.animating).toBe(true);
    expect(part(el, "action")).toBeNull();
  }
});

test("stale and offline data use an icon and offer a way back", async () => {
  const el = await mount<FpFreshnessLine>('<fp-freshness-line state="stale"></fp-freshness-line>');
  let fired = 0;
  el.addEventListener("freshness-refresh", () => fired++);
  expect(el.querySelector("fp-spinner")).toBeNull();
  expect(part(el, "glyph")!.getAttribute("name")).toBe("warning");
  expect(part(el, "action")!.textContent).toBe("Refresh");
  part(el, "action")!.click();
  el.state = "offline";
  await tick();
  expect(part(el, "glyph")!.getAttribute("name")).toBe("x-circle");
  expect(part(el, "action")!.textContent).toBe("Retry");
  expect(part(el, "message")!.getAttribute("role")).toBe("status");
  part(el, "action")!.click();
  expect(fired).toBe(2);
});
