import { afterEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpCommandPalette } from "../src/components/command-palette.ts";

FpCommandPalette.define();

const MARKUP = `<fp-command-palette>
  <fp-menu-label>Pages</fp-menu-label>
  <fp-menu-item value="wallet">Wallet</fp-menu-item>
  <fp-menu-item data-keywords="staking">Pillars</fp-menu-item>
  <fp-menu-label>Actions</fp-menu-label>
  <fp-menu-item shortcut="S">Send</fp-menu-item>
</fp-command-palette>`;

const dialog = (el: Element): HTMLDialogElement => el.querySelector("dialog")!;
const input = (el: Element): HTMLInputElement => el.querySelector("input")!;
const active = (el: Element): string =>
  document.getElementById(input(el).getAttribute("aria-activedescendant") ?? "")?.textContent ?? "";
const shown = (el: Element): number =>
  [...el.querySelectorAll("fp-menu-item")].filter((row) => !(row as HTMLElement).hidden).length;

afterEach(() => document.body.replaceChildren());

test("opens modal on a combobox with the first command active", async () => {
  const el = await mount<FpCommandPalette>(MARKUP);
  expect(dialog(el).open).toBe(false);
  el.show();
  await tick();
  expect(dialog(el).matches(":modal")).toBe(true);
  expect(document.activeElement).toBe(input(el));
  expect(input(el).getAttribute("role")).toBe("combobox");
  expect(el.querySelector('[role="listbox"]')!.querySelectorAll('[role="option"]')).toHaveLength(3);
  expect(active(el)).toContain("Wallet");
});

test("typing filters rows and headings, with a named empty state", async () => {
  const el = await mount<FpCommandPalette>(MARKUP);
  el.show();
  await tick();
  await userEvent.keyboard("stak");
  expect(shown(el)).toBe(1);
  expect(active(el)).toContain("Pillars");
  const headings = [...el.querySelectorAll<HTMLElement>("fp-menu-label")];
  expect(headings.map((heading) => heading.hidden)).toEqual([false, true]);
  await userEvent.keyboard("zzz");
  expect(shown(el)).toBe(0);
  expect(el.querySelector('[data-fp-part="empty"]')!.textContent).toBe("No results for stakzzz");
});

test("arrows wrap, Enter picks and closes, focus returns", async () => {
  const el = await mount<FpCommandPalette>(MARKUP);
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  const picked = vi.fn();
  el.addEventListener("command-select", (event) => picked((event as CustomEvent).detail.value));
  el.show();
  await tick();
  await userEvent.keyboard("[ArrowUp]");
  expect(active(el)).toContain("Send");
  await userEvent.keyboard("[ArrowDown][Enter]");
  expect(picked).toHaveBeenCalledWith("wallet");
  expect(el.open).toBe(false);
  expect(dialog(el).open).toBe(false);
  expect(document.activeElement).toBe(opener);
});

test("Escape asks to close and a cancelled close stays open", async () => {
  const el = await mount<FpCommandPalette>(MARKUP);
  const reasons: string[] = [];
  el.addEventListener("palette-close", (event) => {
    reasons.push((event as CustomEvent).detail.reason);
    if (reasons.length === 1) event.preventDefault();
  });
  el.show();
  await tick();
  await userEvent.keyboard("[Escape]");
  expect(dialog(el).open).toBe(true);
  await userEvent.keyboard("[Escape]");
  expect(dialog(el).open).toBe(false);
  expect(reasons).toEqual(["escape", "escape"]);
});

test("loading hides the rows behind placeholders", async () => {
  const el = await mount<FpCommandPalette>(MARKUP);
  el.loading = true;
  el.show();
  await tick();
  expect(el.querySelector<HTMLElement>('[data-fp-part="options"]')!.hidden).toBe(true);
  expect(el.querySelector('[data-fp-part="loading"]')).not.toBeNull();
  expect(el.querySelector("fp-spinner")).not.toBeNull();
  el.loading = false;
  await tick();
  expect(el.querySelector("fp-spinner")).toBeNull();
});

test("an inline palette leaves the page where the reader put it", async () => {
  const spacer = document.createElement("div");
  spacer.style.blockSize = "200vh";
  document.body.append(spacer);
  await mount<FpCommandPalette>(
    MARKUP.replace("<fp-command-palette>", "<fp-command-palette inline>"),
  );
  document.body.prepend(spacer);
  window.scrollTo(0, 0);
  const el = document.querySelector<FpCommandPalette>("fp-command-palette")!;
  el.query = "";
  await tick();
  expect(window.scrollY).toBe(0);
});
