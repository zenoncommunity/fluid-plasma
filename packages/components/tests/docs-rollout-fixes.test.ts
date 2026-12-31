import { expect, test } from "vitest";

import "@znn/fp-icons";

import { tick } from "./styles.ts";

import { FpContextMenu } from "../src/components/context-menu.ts";
import { FpKeyValueList, FpKeyValueRow } from "../src/components/key-value-list.ts";
import { FpListInput } from "../src/components/list-input.ts";
import { FpOutline } from "../src/components/outline.ts";
import { FpPageTitle } from "../src/components/page-title.ts";
import { FpSpinner } from "../src/components/spinner.ts";
import { FpTab, FpTabs } from "../src/components/tabs.ts";
import { FpToggleButton, FpToggleGroup } from "../src/components/toggle-group.ts";
import { FpTooltip } from "../src/components/tooltip.ts";

for (const element of [
  FpContextMenu,
  FpKeyValueList,
  FpKeyValueRow,
  FpListInput,
  FpOutline,
  FpPageTitle,
  FpSpinner,
  FpTab,
  FpTabs,
  FpToggleButton,
  FpToggleGroup,
  FpTooltip,
]) {
  element.define();
}

async function mount(markup: string): Promise<void> {
  document.body.innerHTML = markup;
  await tick();
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

test("a tooltip follows a trigger changed after it renders", async () => {
  await mount(`<fp-tooltip content="Copy"><button>Copy</button></fp-tooltip>`);
  const tip = document.querySelector<FpTooltip>("fp-tooltip")!;
  tip.openDelay = 0;
  tip.setAttribute("trigger", "focus");
  await tick();
  tip.dispatchEvent(new PointerEvent("pointerenter"));
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(tip.open).toBe(false);
  tip.setAttribute("trigger", "hover");
  await tick();
  tip.dispatchEvent(new PointerEvent("pointerenter"));
  await expect.poll(() => tip.open).toBe(true);
});

test("a spinner with the current tone takes the color around it", async () => {
  await mount(
    `<div style="color: rgb(1, 2, 3)"><fp-spinner tone="current" label="Loading"></fp-spinner></div>`,
  );
  expect(getComputedStyle(document.querySelector("fp-spinner")!).color).toBe("rgb(1, 2, 3)");
});

test("a context menu opened by its attribute opens on its target", async () => {
  await mount(
    `<fp-context-menu><div slot="target" style="position: fixed; left: 200px; top: 160px; width: 100px; height: 40px">Row</div><fp-menu-item value="a">Copy</fp-menu-item></fp-context-menu>`,
  );
  const menu = document.querySelector<FpContextMenu>("fp-context-menu")!;
  menu.setAttribute("open", "");
  await tick();
  const anchor = menu.querySelector<HTMLElement>('[data-fp-part="anchor"]')!;
  expect(anchor.style.left).toBe("250px");
  expect(anchor.style.top).toBe("180px");
});

test("an outline drops its generated links when for is cleared and rebuilds when restored", async () => {
  await mount(`<main id="page"><h2>One</h2></main><fp-outline for="#page"></fp-outline>`);
  const outline = document.querySelector<FpOutline>("fp-outline")!;
  await expect.poll(() => outline.querySelectorAll("a").length).toBe(1);
  outline.for = "";
  await tick();
  await frame();
  await expect.poll(() => outline.querySelectorAll("a").length).toBe(0);
  outline.for = "#page";
  await tick();
  await frame();
  await expect.poll(() => outline.querySelectorAll("a").length).toBe(1);
});

test("a short page title keeps its description on the next line", async () => {
  await mount(
    `<div style="width: 860px"><fp-page-title><h1 slot="title">Menu</h1><p slot="description">A list of actions.</p></fp-page-title></div>`,
  );
  const title = document.querySelector("h1")!.getBoundingClientRect();
  const description = document.querySelector("p")!.getBoundingClientRect();
  expect(description.top).toBeGreaterThanOrEqual(title.bottom);
});

test("a single-select toggle group preserves values containing commas", async () => {
  const first = '[{"key":"amount","label":"Amount"}]';
  const second = '[{"key":"hash","label":"Hash"}]';
  await mount(
    `<fp-toggle-group value='${first}'><fp-toggle-button value='${first}'>A</fp-toggle-button><fp-toggle-button value='${second}'>B</fp-toggle-button></fp-toggle-group>`,
  );
  const buttons = [...document.querySelectorAll<FpToggleButton>("fp-toggle-button")];
  expect(buttons[0]!.pressed).toBe(true);
  expect(buttons[1]!.pressed).toBe(false);
});

test("list-input tolerates removing the errors attribute", async () => {
  await mount(
    `<fp-list-input fields='[{"key":"amount","label":"Amount"}]' value='[{"amount":"5"}]' errors='[{"row":0,"field":"amount","message":"Too high"}]'></fp-list-input>`,
  );
  const list = document.querySelector<FpListInput>("fp-list-input")!;
  list.removeAttribute("errors");
  await tick();
  expect(list.querySelector('[data-fp-part="row-error"]')).toBeNull();
});

test("key-value-row adopts slot=key on loading and preserves slotted value across loading toggles", async () => {
  await mount(
    `<fp-key-value-list><fp-key-value-row loading><span slot="key">Status</span><strong>Live</strong></fp-key-value-row></fp-key-value-list>`,
  );
  const row = document.querySelector<FpKeyValueRow>("fp-key-value-row")!;
  expect(row.querySelector('[data-fp-part="key"]')?.textContent?.trim()).toBe("Status");
  row.loading = false;
  await tick();
  expect(row.querySelector('[data-fp-part="slot"] strong')?.textContent).toBe("Live");
  row.loading = true;
  await tick();
  row.loading = false;
  await tick();
  expect(row.querySelector('[data-fp-part="slot"] strong')?.textContent).toBe("Live");
});

test("tabs animate thumb once revealed after mounting inside a hidden container", async () => {
  await mount(
    `<div id="wrap" style="display: none"><fp-tabs value="a"><fp-tab value="a">One</fp-tab><fp-tab value="b">Two</fp-tab></fp-tabs></div>`,
  );
  const wrap = document.querySelector<HTMLElement>("#wrap")!;
  const list = document.querySelector<HTMLElement>('fp-tabs [data-fp-part="list"]')!;
  expect(list.hasAttribute("data-ready")).toBe(false);
  wrap.style.display = "block";
  await expect.poll(() => list.getAttribute("data-ready")).toBe("true");
});
