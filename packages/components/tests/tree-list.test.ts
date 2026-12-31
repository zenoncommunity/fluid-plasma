import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { reducedMotion, resolved, tick } from "./styles.ts";

import { FpTreeItem, FpTreeList } from "../src/components/tree-list.ts";
FpTreeItem.define();
FpTreeList.define();

const TREE = `
  <fp-tree-item label="Accounts" expanded>
    <fp-tree-item label="Savings"></fp-tree-item>
    <fp-tree-item label="Pillars">
      <fp-tree-item label="Alpha"></fp-tree-item>
    </fp-tree-item>
  </fp-tree-item>
  <fp-tree-item label="Contacts">
    <fp-tree-item label="Ada"></fp-tree-item>
  </fp-tree-item>
  <fp-tree-item label="Archive" disabled></fp-tree-item>`;

async function make(markup = TREE): Promise<FpTreeList> {
  const el = document.createElement("fp-tree-list") as FpTreeList;
  el.innerHTML = markup;
  document.body.replaceChildren(el);
  await tick();
  return el;
}

const item = (label: string): FpTreeItem =>
  document.querySelector<FpTreeItem>(`fp-tree-item[aria-label="${label}"]`)!;
const row = (label: string): HTMLElement =>
  item(label).querySelector<HTMLElement>(':scope > [data-fp-part="row"]')!;
const glyph = (label: string, part: string): string | null =>
  row(label).querySelector(`[data-fp-part="${part}"]`)?.getAttribute("name") ?? null;
const focused = (): string | null => document.activeElement?.getAttribute("aria-label") ?? null;
const press = async (key: string): Promise<void> => {
  await userEvent.keyboard(key);
  await tick();
};

test("the tree exposes levels, expanded state and groups", async () => {
  const el = await make();
  expect(el.getAttribute("role")).toBe("tree");
  expect(el.getAttribute("aria-label")).toBe("Tree");
  expect(item("Accounts").getAttribute("role")).toBe("treeitem");
  expect(item("Accounts").getAttribute("aria-level")).toBe("1");
  expect(item("Alpha").getAttribute("aria-level")).toBe("3");
  expect(item("Accounts").getAttribute("aria-expanded")).toBe("true");
  expect(item("Pillars").getAttribute("aria-expanded")).toBe("false");
  expect(item("Savings").hasAttribute("aria-expanded")).toBe(false);
  expect(item("Savings").parentElement!.getAttribute("role")).toBe("group");
  expect(item("Archive").getAttribute("aria-disabled")).toBe("true");
});

test("rows carry guides, carets and file or folder icons on the board geometry", async () => {
  const el = await make();
  expect(getComputedStyle(el).inlineSize).toBe("280px");
  expect(getComputedStyle(el).borderTopLeftRadius).toBe("22px");
  expect(getComputedStyle(el).paddingTop).toBe("8px");
  expect(row("Accounts").getBoundingClientRect().height).toBe(32);
  expect(getComputedStyle(row("Accounts")).borderTopLeftRadius).toBe("10px");
  expect(glyph("Accounts", "caret")).toBe("caret-down");
  expect(glyph("Contacts", "caret")).toBe("caret-right");
  expect(glyph("Accounts", "glyph")).toBe("folder");
  expect(glyph("Savings", "glyph")).toBe("file");
  expect(row("Savings").querySelectorAll('[data-fp-part="guide"]')).toHaveLength(1);
  const indent = (label: string): number =>
    row(label).querySelector('[data-fp-part="label"]')!.getBoundingClientRect().left;
  expect(indent("Savings") - indent("Accounts")).toBe(22);
});

test("arrow keys walk the visible rows and open and close branches", async () => {
  await make();
  expect(item("Accounts").tabIndex).toBe(0);
  expect(item("Savings").tabIndex).toBe(-1);
  item("Accounts").focus();
  await press("[ArrowDown]");
  expect(focused()).toBe("Savings");
  await press("[ArrowDown]");
  expect(focused()).toBe("Pillars");
  await press("[ArrowRight]");
  expect(item("Pillars").getAttribute("aria-expanded")).toBe("true");
  expect(focused()).toBe("Pillars");
  await press("[ArrowRight]");
  expect(focused()).toBe("Alpha");
  await press("[ArrowLeft]");
  expect(focused()).toBe("Pillars");
  await press("[ArrowLeft]");
  expect(item("Pillars").getAttribute("aria-expanded")).toBe("false");
  await press("[ArrowLeft]");
  expect(focused()).toBe("Accounts");
  await press("[End]");
  expect(focused()).toBe("Archive");
  await press("[ArrowUp]");
  expect(focused()).toBe("Contacts");
  await press("[Home]");
  expect(focused()).toBe("Accounts");
  expect(item("Accounts").tabIndex).toBe(0);
});

test("Enter and Space select, Enter also toggles, disabled rows stay put", async () => {
  const el = await make();
  const events: string[] = [];
  el.addEventListener("tree-select", (event) => {
    events.push(`select:${(event as CustomEvent).detail.value}`);
  });
  el.addEventListener("tree-toggle", (event) => {
    const { value, expanded } = (event as CustomEvent).detail;
    events.push(`toggle:${value}:${expanded}`);
  });
  item("Contacts").focus();
  await press(" ");
  expect(item("Contacts").getAttribute("aria-selected")).toBe("true");
  expect(item("Contacts").getAttribute("aria-expanded")).toBe("false");
  await press("[Enter]");
  expect(item("Contacts").getAttribute("aria-expanded")).toBe("true");
  item("Archive").focus();
  await press("[Enter]");
  expect(item("Archive").getAttribute("aria-selected")).toBe("false");
  expect(events).toEqual(["select:Contacts", "select:Contacts", "toggle:Contacts:true"]);
});

test("clicking selects one row in the accent and the caret only toggles", async () => {
  await make();
  await userEvent.click(row("Savings"));
  await tick();
  expect(item("Savings").getAttribute("aria-selected")).toBe("true");
  await expect
    .poll(() => getComputedStyle(row("Savings")).backgroundColor)
    .toBe(resolved("color", "var(--fp-accent-brand)"));
  await userEvent.click(row("Contacts").querySelector('[data-fp-part="caret"]')!);
  await tick();
  expect(item("Contacts").getAttribute("aria-expanded")).toBe("true");
  expect(item("Contacts").getAttribute("aria-selected")).toBe("false");
  expect(item("Savings").getAttribute("aria-selected")).toBe("true");
  expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(1);
});

test("keyboard focus draws the ink halo on the row", async () => {
  const el = await make();
  const before = document.createElement("button");
  document.body.prepend(before);
  before.focus();
  await press("[Tab]");
  expect(focused()).toBe("Accounts");
  await expect
    .poll(() => getComputedStyle(row("Accounts")).boxShadow)
    .toBe(resolved("box-shadow", "var(--fp-halo-ink-focus)", el));
});

test("loading shows three bones until the children arrive", async () => {
  await make('<fp-tree-item label="Accounts" loading expanded></fp-tree-item>');
  const parent = item("Accounts");
  expect(parent.getAttribute("aria-busy")).toBe("true");
  expect(parent.querySelectorAll('[data-fp-part="bones"] > span')).toHaveLength(3);
  const child = document.createElement("fp-tree-item");
  child.setAttribute("label", "Savings");
  parent.append(child);
  parent.loading = false;
  await tick();
  expect(parent.querySelector('[data-fp-part="bones"]')).toBeNull();
  expect(parent.hasAttribute("aria-busy")).toBe(false);
  expect(item("Savings").parentElement!.getAttribute("role")).toBe("group");
  expect(item("Savings").getAttribute("aria-level")).toBe("2");
});

test("renaming and re-rendering keeps one row and one group per item", async () => {
  const el = await make();
  const accounts = item("Accounts");
  const before = row("Accounts");
  accounts.label = "Wallets";
  el.label = "Files";
  await tick();
  expect(el.getAttribute("aria-label")).toBe("Files");
  expect(row("Wallets")).toBe(before);
  expect(before.textContent).toBe("Wallets");
  expect(accounts.querySelectorAll(':scope > [data-fp-part="row"]')).toHaveLength(1);
  expect(accounts.querySelectorAll(':scope > [data-fp-part="group"]')).toHaveLength(1);
});

test("reduced motion drops the transition", async () => {
  await make();
  const target = row("Accounts");
  expect(getComputedStyle(target).transitionProperty).not.toBe("none");
  await reducedMotion("reduce");
  try {
    expect(getComputedStyle(target).transitionProperty).toBe("none");
  } finally {
    await reducedMotion("no-preference");
  }
});
