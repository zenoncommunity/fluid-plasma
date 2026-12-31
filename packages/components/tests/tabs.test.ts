import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { resolved, settles, tick } from "./styles.ts";

import { FpTab, FpTabs } from "../src/components/tabs.ts";
FpTab.define();
FpTabs.define();

async function make(markup: string): Promise<FpTabs> {
  const holder = document.createElement("div");
  holder.innerHTML = markup;
  const el = holder.firstElementChild as FpTabs;
  document.body.replaceChildren(el);
  await tick();
  return el;
}

const PANELS = `
  <fp-tabs label="Sections">
    <fp-tab value="a">Overview</fp-tab>
    <fp-tab value="b" count="4">API</fp-tab>
    <fp-tab value="c" disabled>Soon</fp-tab>
    <fp-tab value="d">Lab</fp-tab>
    <div slot="panel" data-value="a">Alpha</div>
    <div slot="panel" data-value="b">Beta</div>
    <div slot="panel" data-value="d">Delta</div>
  </fp-tabs>`;

const buttons = (el: FpTabs): HTMLButtonElement[] =>
  [...el.querySelectorAll("fp-tab button")].map((button) => button as HTMLButtonElement);
const shown = (el: FpTabs): string[] =>
  [...el.querySelectorAll<HTMLElement>('[slot="panel"]')]
    .filter((panel) => !panel.hidden)
    .map((panel) => panel.textContent);

test("panel tabs are a tablist with one selected, tabbable tab", async () => {
  const el = await make(PANELS);
  const list = el.querySelector('[data-fp-part="list"]')!;
  expect(list.getAttribute("role")).toBe("tablist");
  expect(list.getAttribute("aria-label")).toBe("Sections");
  expect(el.value).toBe("a");
  const [first, second] = buttons(el);
  expect(first!.getAttribute("role")).toBe("tab");
  expect(first!.getAttribute("aria-selected")).toBe("true");
  expect(first!.tabIndex).toBe(0);
  expect(second!.tabIndex).toBe(-1);
  expect(shown(el)).toEqual(["Alpha"]);
  const panel = el.querySelector('[slot="panel"]')!;
  expect(panel.getAttribute("role")).toBe("tabpanel");
  expect(panel.getAttribute("aria-labelledby")).toBe(first!.closest("fp-tab")!.id);
  expect(first!.getAttribute("aria-controls")).toBe(panel.id);
});

test("click selects and fires change once; disabled tabs do nothing", async () => {
  const el = await make(PANELS);
  const seen: string[] = [];
  el.addEventListener("change", (event) =>
    seen.push((event as CustomEvent<{ value: string }>).detail.value),
  );
  buttons(el)[1]!.click();
  buttons(el)[1]!.click();
  buttons(el)[2]!.click();
  await tick();
  expect(seen).toEqual(["b"]);
  expect(shown(el)).toEqual(["Beta"]);
});

test("arrows, Home and End move between enabled tabs", async () => {
  const el = await make(PANELS);
  buttons(el)[0]!.focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(el.value).toBe("b");
  expect(document.activeElement).toBe(buttons(el)[1]);
  await userEvent.keyboard("{ArrowRight}");
  expect(el.value, "skips the disabled tab").toBe("d");
  await userEvent.keyboard("{ArrowRight}");
  expect(el.value, "wraps").toBe("a");
  await userEvent.keyboard("{End}");
  expect(el.value).toBe("d");
  await userEvent.keyboard("{Home}");
  expect(el.value).toBe("a");
  await userEvent.keyboard("{ArrowLeft}");
  expect(el.value).toBe("d");
});

test("setting value selects without firing change", async () => {
  const el = await make(PANELS);
  let changes = 0;
  el.addEventListener("change", () => changes++);
  el.value = "b";
  await tick();
  expect(shown(el)).toEqual(["Beta"]);
  expect(buttons(el)[1]!.getAttribute("aria-selected")).toBe("true");
  expect(changes).toBe(0);
});

test("link tabs are navigation with aria-current, not a tablist", async () => {
  const el = await make(`
    <fp-tabs label="Component">
      <fp-tab href="#overview" current>Overview</fp-tab>
      <fp-tab href="#api">API</fp-tab>
    </fp-tabs>`);
  expect(el.getAttribute("role")).toBe("navigation");
  expect(el.getAttribute("aria-label")).toBe("Component");
  expect(el.querySelector("[role=tablist], [role=tab]")).toBeNull();
  const [first, second] = [...el.querySelectorAll("a")];
  expect(first!.getAttribute("aria-current")).toBe("page");
  expect(second!.hasAttribute("aria-current")).toBe(false);
  const thumb = el.querySelector<HTMLElement>('[data-fp-part="thumb"]')!;
  expect(thumb).not.toBeNull();
  await settles(
    () => getComputedStyle(thumb).backgroundColor,
    resolved("color", "var(--fp-accent-brand)"),
  );
});

test("the segment list is ink and the selected tab is Zen green; underline sits on the page", async () => {
  const el = await make(PANELS);
  const list = el.querySelector('[data-fp-part="list"]')!;
  expect(getComputedStyle(list).backgroundColor).toBe(resolved("color", "var(--fp-ink)"));
  const thumb = list.querySelector<HTMLElement>('[data-fp-part="thumb"]')!;
  expect(thumb).not.toBeNull();
  expect(list.getAttribute("data-ready")).toBe("true");
  expect(list.getAttribute("data-fluid-thumb")).toBe("true");
  await settles(
    () => getComputedStyle(thumb).backgroundColor,
    resolved("color", "var(--fp-accent-brand)"),
  );
  const initialTransform = thumb.style.transform;
  buttons(el)[1]!.click();
  await tick();
  expect(thumb.style.transform).not.toBe(initialTransform);
  el.variant = "underline";
  await el.updateComplete;
  expect(getComputedStyle(list).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(list.querySelector('[data-fp-part="thumb"]')).toBeNull();
  await userEvent.unhover(page.elementLocator(document.body));
  await settles(() => getComputedStyle(buttons(el)[0]!).backgroundColor, "rgba(0, 0, 0, 0)");
});

test("tabs added later join the list", async () => {
  const el = await make(PANELS);
  el.insertAdjacentHTML("beforeend", `<fp-tab value="e">Extra</fp-tab>`);
  await tick();
  expect(el.querySelectorAll('[data-fp-part="list"] > fp-tab')).toHaveLength(5);
});
