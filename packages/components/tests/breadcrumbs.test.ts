import { expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { reducedMotion, resolved, tick } from "./styles.ts";

import { FpBreadcrumbs, FpCrumb } from "../src/components/breadcrumbs.ts";
FpCrumb.define();
FpBreadcrumbs.define();

const CRUMBS = `
  <fp-crumb href="#explorer">Explorer</fp-crumb>
  <fp-crumb href="#accounts">Accounts</fp-crumb>
  <fp-crumb current>z1qzal6…xp4s</fp-crumb>`;

async function make(attrs: Record<string, string> = {}): Promise<FpBreadcrumbs> {
  const el = document.createElement("fp-breadcrumbs") as FpBreadcrumbs;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = CRUMBS;
  document.body.replaceChildren(el);
  await tick();
  return el;
}

const crumbs = (el: Element): FpCrumb[] => [...el.querySelectorAll<FpCrumb>("fp-crumb")];
const control = (crumb: Element): HTMLElement =>
  crumb.querySelector<HTMLElement>('[data-fp-part="control"]')!;
const shown = (element: Element): boolean => getComputedStyle(element).display !== "none";

test("a named navigation landmark holds a list of crumbs", async () => {
  const el = await make();
  expect(el.getAttribute("role")).toBe("navigation");
  expect(el.getAttribute("aria-label")).toBe("Breadcrumb");
  expect(el.querySelector('[role="list"]')!.querySelectorAll('[role="listitem"]')).toHaveLength(3);
  expect(control(crumbs(el)[0]!).localName).toBe("a");
  expect(control(crumbs(el)[2]!).localName).toBe("span");
  expect(control(crumbs(el)[2]!).getAttribute("aria-current")).toBe("page");
  expect(shown(crumbs(el)[0]!.querySelector('[data-fp-part="separator"]')!)).toBe(false);
  expect(shown(crumbs(el)[1]!.querySelector('[data-fp-part="separator"]')!)).toBe(true);
});

test.each([
  ["m", "28px", "14px", "14px"],
  ["s", "22px", "12px", "11px"],
])("size %s sets crumb height, text and caret", async (size, height, font, caret) => {
  const el = await make({ size });
  const link = control(crumbs(el)[1]!);
  expect(getComputedStyle(link).blockSize).toBe(height);
  expect(getComputedStyle(link).fontSize).toBe(font);
  expect(getComputedStyle(crumbs(el)[1]!.querySelector("fp-icon")!).fontSize).toBe(caret);
  expect(getComputedStyle(link).borderTopLeftRadius).toBe("8px");
});

test("collapsed folds the middle behind a button that expands and takes focus", async () => {
  const el = await make({ collapsed: "" });
  const expand = vi.fn();
  el.addEventListener("expand", expand);
  expect(shown(crumbs(el)[1]!)).toBe(false);
  const more = el.querySelector<HTMLButtonElement>('[data-fp-part="more"] button')!;
  expect(more.getAttribute("aria-label")).toBe("Show all steps");
  expect(more.closest('[role="listitem"]')!.previousElementSibling).toBe(crumbs(el)[0]);
  await userEvent.click(more);
  await tick();
  expect(expand).toHaveBeenCalledOnce();
  expect(el.collapsed).toBe(false);
  expect(shown(crumbs(el)[1]!)).toBe(true);
  expect(el.querySelector('[data-fp-part="more"]')).toBeNull();
  expect(document.activeElement).toBe(control(crumbs(el)[1]!));
});

test("copy adds a button that reports and writes the full value", async () => {
  const el = await make({ copy: "z1qzal6c5s9rjnnxd2z7dvdhxpfmmj4fmncxp4s" });
  const events: string[] = [];
  el.addEventListener("crumb-copy", (event) => {
    events.push((event as CustomEvent<{ value: string }>).detail.value);
    event.preventDefault();
  });
  const button = el.querySelector<HTMLButtonElement>('[data-fp-part="copy"]')!;
  expect(button.getAttribute("aria-label")).toBe("Copy to clipboard");
  expect(button.querySelector("fp-icon")!.getAttribute("name")).toBe("copy");
  await userEvent.click(button);
  expect(events).toEqual(["z1qzal6c5s9rjnnxd2z7dvdhxpfmmj4fmncxp4s"]);
  el.copy = "";
  await tick();
  expect(el.querySelector('[data-fp-part="copy"]')).toBeNull();
});

test("loading swaps the crumbs for three bones and marks the landmark busy", async () => {
  const el = await make({ loading: "" });
  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(shown(el.querySelector('[data-fp-part="list"]')!)).toBe(false);
  const bones = [...el.querySelectorAll('[data-fp-part="bone"]')];
  expect(bones.map((bone) => getComputedStyle(bone).inlineSize)).toEqual(["60px", "80px", "110px"]);
  expect(getComputedStyle(bones[0]!).backgroundColor).toBe(
    resolved("color", "var(--fp-button-disabled)"),
  );
  el.loading = false;
  await tick();
  expect(el.hasAttribute("aria-busy")).toBe(false);
  expect(el.querySelector('[data-fp-part="bones"]')).toBeNull();
});

test("re-renders keep crumb nodes and never duplicate the trail parts", async () => {
  const el = await make({ copy: "value", collapsed: "" });
  const [first, second] = crumbs(el);
  const link = control(first!);
  el.label = "Path";
  el.size = "s";
  first!.href = "#home";
  await tick();
  expect(el.getAttribute("aria-label")).toBe("Path");
  expect(control(first!)).toBe(link);
  expect(link.getAttribute("href")).toBe("#home");
  expect(crumbs(el)[1]).toBe(second);
  expect(el.querySelectorAll('[data-fp-part="list"]')).toHaveLength(1);
  expect(el.querySelectorAll('[data-fp-part="more"]')).toHaveLength(1);
  expect(el.querySelectorAll('[data-fp-part="copy"]')).toHaveLength(1);
  const added = document.createElement("fp-crumb");
  added.textContent = "Detail";
  el.append(added);
  await tick();
  expect(el.querySelector('[data-fp-part="list"]')!.lastElementChild).toBe(added);
  expect(added.getAttribute("role")).toBe("listitem");
});

test("reduced motion drops the transition", async () => {
  const el = await make();
  const target = control(crumbs(el)[0]!);
  expect(getComputedStyle(target).transitionProperty).not.toBe("none");
  await reducedMotion("reduce");
  try {
    expect(getComputedStyle(target).transitionProperty).toBe("none");
  } finally {
    await reducedMotion("no-preference");
  }
});

test("a crumb shows its icon before the text and keeps the text as its name", async () => {
  const el = await make();
  const [first] = crumbs(el);
  first!.icon = "grid-four";
  await tick();
  const link = control(first!);
  expect(link.firstElementChild?.getAttribute("name")).toBe("grid-four");
  expect(link.textContent?.trim()).toBe("Explorer");
  first!.icon = "";
  await tick();
  expect(control(first!).querySelector("fp-icon")).toBeNull();
});

test("a crumb with only an icon is named by its label", async () => {
  const el = await make();
  const crumb = document.createElement("fp-crumb") as FpCrumb;
  crumb.setAttribute("href", "#overview");
  crumb.setAttribute("icon", "grid-four");
  crumb.setAttribute("label", "Overview");
  el.prepend(crumb);
  await tick();
  const link = control(crumb);
  expect(link.getAttribute("aria-label")).toBe("Overview");
  expect(link.hasAttribute("data-icon-only")).toBe(true);
  expect(getComputedStyle(link.querySelector("fp-icon")!).fontSize).toBe("20px");
});
