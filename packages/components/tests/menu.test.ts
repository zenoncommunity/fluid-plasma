import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { resolved, tick } from "./styles.ts";

import { FpContextMenu } from "../src/components/context-menu.ts";
import { FpMenu, FpMenuItem, FpMenuLabel } from "../src/components/menu.ts";
import { FpMoreMenu } from "../src/components/more-menu.ts";

FpMenu.define();
FpMenuItem.define();
FpMenuLabel.define();
FpContextMenu.define();
FpMoreMenu.define();

const ROWS = `
  <fp-menu-label>Network</fp-menu-label>
  <fp-menu-item value="main" shortcut="⌘M">Mainnet</fp-menu-item>
  <fp-menu-item>Testnet</fp-menu-item>
  <fp-menu-label></fp-menu-label>
  <fp-menu-item tone="danger" icon="x">Remove</fp-menu-item>
  <fp-menu-item disabled>Devnet</fp-menu-item>`;

const DROPDOWN = `<fp-menu label="Networks"><button slot="trigger" type="button">Open</button>${ROWS}</fp-menu>`;

const panel = (el: Element): HTMLElement => el.querySelector('[data-fp-part="panel"]')!;
const item = (el: Element, text: string): FpMenuItem =>
  [...el.querySelectorAll<FpMenuItem>("fp-menu-item")].find((row) =>
    row.textContent!.includes(text),
  )!;
const trigger = (el: Element): HTMLButtonElement =>
  el.querySelector('[slot="trigger"], [data-fp-part="trigger"]')!;
const focused = (): string => document.activeElement?.textContent?.trim() ?? "";

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("without a trigger the menu sits in the page with menu roles and one tab stop", async () => {
  const el = await mount<FpMenu>(`<fp-menu label="Networks">${ROWS}</fp-menu>`);
  expect(panel(el).getAttribute("role")).toBe("menu");
  expect(panel(el).getAttribute("aria-label")).toBe("Networks");
  const rows = [...el.querySelectorAll("fp-menu-item")];
  expect(rows.map((row) => row.getAttribute("role"))).toEqual(Array(4).fill("menuitem"));
  expect(rows.map((row) => (row as HTMLElement).tabIndex)).toEqual([0, -1, -1, -1]);
  const labels = [...el.querySelectorAll("fp-menu-label")];
  expect(labels.map((label) => label.getAttribute("role"))).toEqual(["separator", "separator"]);
  expect(labels.map((label) => label.getAttribute("data-kind"))).toEqual(["title", "divider"]);
  expect(el.querySelector("[popover]")).toBeNull();
});

test("the surface follows the 22/6/16 geometry with a curved top light", async () => {
  const el = await mount<FpMenu>(`<fp-menu label="Networks">${ROWS}</fp-menu>`);
  const surface = getComputedStyle(panel(el));
  const row = getComputedStyle(item(el, "Testnet"));
  expect(surface.borderTopLeftRadius).toBe("22px");
  expect(surface.paddingTop).toBe("6px");
  expect(surface.width).toBe("280px");
  expect(surface.borderTopWidth).toBe("0px");
  expect(surface.boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)", panel(el)));
  expect(row.borderTopLeftRadius).toBe("16px");
  expect(row.minHeight).toBe("36px");
});

test("the trigger opens it, arrows and Home and End move, Escape returns focus", async () => {
  const el = await mount<FpMenu>(DROPDOWN);
  const toggles = vi.fn();
  el.addEventListener("menu-toggle", toggles);
  expect(trigger(el).getAttribute("aria-haspopup")).toBe("menu");
  expect(trigger(el).getAttribute("aria-expanded")).toBe("false");
  expect(el.querySelector('[data-fp-part="layer"]')!.matches(":popover-open")).toBe(false);
  trigger(el).focus();
  await userEvent.keyboard("[ArrowDown]");
  await until(() => focused().startsWith("Mainnet"));
  expect(trigger(el).getAttribute("aria-expanded")).toBe("true");
  await userEvent.keyboard("[ArrowDown]");
  expect(focused()).toBe("Testnet");
  await userEvent.keyboard("[End]");
  expect(focused()).toBe("Devnet");
  await userEvent.keyboard("[ArrowDown]");
  expect(focused().startsWith("Mainnet")).toBe(true);
  await userEvent.keyboard("[ArrowUp]");
  expect(focused()).toBe("Devnet");
  await userEvent.keyboard("[Home]");
  expect(focused().startsWith("Mainnet")).toBe(true);
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
  expect(document.activeElement).toBe(trigger(el));
  expect(toggles).toHaveBeenCalledTimes(2);
});

test("typing moves to the matching row", async () => {
  const el = await mount<FpMenu>(DROPDOWN);
  trigger(el).focus();
  await userEvent.keyboard("[ArrowDown]");
  await until(() => focused().startsWith("Mainnet"));
  await userEvent.keyboard("te");
  expect(focused()).toBe("Testnet");
});

test("picking reports the value and closes, unless cancelled or disabled", async () => {
  const el = await mount<FpMenu>(DROPDOWN);
  const picked = vi.fn();
  el.addEventListener("menu-select", (event) => picked((event as CustomEvent).detail.value));
  el.show();
  await tick();
  item(el, "Devnet").click();
  expect(picked).not.toHaveBeenCalled();
  item(el, "Mainnet").click();
  expect(picked).toHaveBeenLastCalledWith("main");
  expect(el.open).toBe(false);
  el.addEventListener("menu-select", (event) => event.preventDefault(), { once: true });
  el.show();
  await tick();
  item(el, "Testnet").click();
  expect(picked).toHaveBeenLastCalledWith("Testnet");
  expect(el.open).toBe(true);
  document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  expect(el.open).toBe(false);
});

test("checkable rows toggle and stay open", async () => {
  const el = await mount<FpMenu>(
    `<fp-menu><button slot="trigger">Open</button><fp-menu-item checkable>Fees</fp-menu-item></fp-menu>`,
  );
  el.show();
  await tick();
  const row = item(el, "Fees");
  expect(row.getAttribute("role")).toBe("menuitemcheckbox");
  row.click();
  await tick();
  expect([row.getAttribute("aria-checked"), el.open]).toEqual(["true", true]);
  expect(row.querySelector('[data-fp-part="check"]')).not.toBeNull();
});

test("a submenu opens and closes with the side arrows", async () => {
  const el = await mount<FpMenu>(
    `<fp-menu><button slot="trigger">Open</button><fp-menu-item>Send to<fp-menu slot="submenu" label="Send to"><fp-menu-item>Wallet 1</fp-menu-item></fp-menu></fp-menu-item></fp-menu>`,
  );
  el.show(0);
  await until(() => document.activeElement?.localName === "fp-menu-item");
  const parent = document.activeElement as FpMenuItem;
  expect(parent.getAttribute("aria-haspopup")).toBe("menu");
  expect(parent.getAttribute("aria-label")).toBe("Send to");
  await userEvent.keyboard("[ArrowRight]");
  expect(parent.getAttribute("aria-expanded")).toBe("true");
  expect(focused()).toBe("Wallet 1");
  await userEvent.keyboard("[ArrowLeft]");
  expect(document.activeElement).toBe(parent);
  expect(parent.getAttribute("aria-expanded")).toBe("false");
  expect(el.open).toBe(true);
});

test("loading and empty states replace the rows", async () => {
  const el = await mount<FpMenu>(`<fp-menu loading></fp-menu>`);
  expect(el.querySelector('[data-fp-part="status"]')!.textContent).toContain("Loading");
  expect(el.querySelector("fp-spinner")).not.toBeNull();
  el.loading = false;
  await tick();
  expect(el.querySelector('[data-fp-part="status"]')!.textContent).toContain("No results");
});

test("with motion the panel pours on a canvas and lets it go after closing", async () => {
  await moving();
  const el = await mount<FpMenu>(DROPDOWN);
  el.show();
  await tick();
  const layer = el.querySelector<HTMLElement>('[data-fp-part="layer"]')!;
  const liquid = layer.dataset.liquid;
  expect(["true", "false"]).toContain(liquid);
  if (liquid === "true") expect(layer.querySelector("canvas")).not.toBeNull();
  el.hide();
  await until(() => !layer.matches(":popover-open"));
  expect(layer.querySelector("canvas")).toBeNull();
});

test("under reduced motion there is no canvas", async () => {
  const el = await mount<FpMenu>(DROPDOWN);
  el.show();
  await tick();
  expect(el.querySelector("canvas")).toBeNull();
  expect(getComputedStyle(panel(el)).visibility).toBe("visible");
});

test("moving the element keeps one panel and drops every listener on removal", async () => {
  const el = await mount<FpMenu>(DROPDOWN);
  el.show();
  await tick();
  const added = panel(el);
  const host = document.createElement("div");
  document.body.append(host);
  host.append(el);
  await tick();
  expect(el.querySelectorAll('[data-fp-part="panel"]')).toHaveLength(1);
  expect(panel(el)).toBe(added);
  const spy = vi.spyOn(el, "hide");
  el.remove();
  document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  expect(spy).not.toHaveBeenCalled();
});

test("the more menu has a named round trigger in two sizes", async () => {
  const el = await mount<FpMoreMenu>(`<fp-more-menu>${ROWS}</fp-more-menu>`);
  expect(trigger(el).getAttribute("aria-label")).toBe("More actions");
  expect(getComputedStyle(trigger(el)).width).toBe("40px");
  el.size = "s";
  await tick();
  expect(getComputedStyle(trigger(el)).width).toBe("32px");
  await userEvent.click(trigger(el));
  await tick();
  expect([el.open, trigger(el).getAttribute("aria-expanded")]).toEqual([true, "true"]);
  el.disabled = true;
  await tick();
  expect(trigger(el).disabled).toBe(true);
});

const CONTEXT = `<fp-context-menu><div slot="target" style="width:280px;height:56px">z1qzal6</div>${ROWS}</fp-context-menu>`;
const target = (el: Element): HTMLElement => el.querySelector('[slot="target"]')!;

test("right click opens at the pointer and Escape returns to the target", async () => {
  const el = await mount<FpContextMenu>(CONTEXT);
  expect(target(el).tabIndex).toBe(0);
  const box = target(el).getBoundingClientRect();
  const event = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
    clientX: box.left + 40,
    clientY: box.top + 10,
  });
  target(el).dispatchEvent(event);
  await tick();
  expect(event.defaultPrevented).toBe(true);
  expect(el.open).toBe(true);
  expect(panel(el).getBoundingClientRect().left).toBeCloseTo(box.left + 44, 0);
  expect(target(el).getAttribute("data-state")).toBe("open");
  item(el, "Testnet").focus();
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
  expect(document.activeElement).toBe(target(el));
});

test("Shift+F10 opens it and focuses the first row, an outside press closes it", async () => {
  const el = await mount<FpContextMenu>(CONTEXT);
  target(el).focus();
  await userEvent.keyboard("{Shift>}{F10}{/Shift}");
  await until(() => focused().startsWith("Mainnet"));
  document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  expect(el.open).toBe(false);
});

test("a long press opens it on touch and a drag cancels it", async () => {
  const el = await mount<FpContextMenu>(CONTEXT);
  const press = (type: string, x: number): void => {
    target(el).dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerType: "touch", clientX: x, clientY: 20 }),
    );
  };
  press("pointerdown", 20);
  press("pointermove", 60);
  await new Promise((resolve) => setTimeout(resolve, 520));
  expect(el.open).toBe(false);
  press("pointerdown", 20);
  await new Promise((resolve) => setTimeout(resolve, 520));
  expect(el.open).toBe(true);
});
