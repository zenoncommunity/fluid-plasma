import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { reducedMotion, resolved, tick } from "./styles.ts";

import { FpTable, FpTableHeadCell, FpTableRow } from "../src/components/table.ts";
FpTableHeadCell.define();
FpTableRow.define();
FpTable.define();

const MARKUP = `
  <fp-table-head-cell column="hash" mono>Hash</fp-table-head-cell>
  <fp-table-head-cell column="amount" align="end" width="130px" sortable>Amount</fp-table-head-cell>
  <fp-table-head-cell column="age" width="110px" tone="muted" sortable sort="descending">Age</fp-table-head-cell>
  <fp-table-row value="a"><a href="/a">aaa</a><span>1</span><span>now</span></fp-table-row>
  <fp-table-row value="b"><a href="/b">bbb</a><span>2</span><span>then</span></fp-table-row>`;

async function make(attributes = "", markup = MARKUP): Promise<FpTable> {
  document.body.innerHTML = `<div style="inline-size:800px"><fp-table label="Tx" ${attributes}>${markup}</fp-table></div>`;
  await tick();
  return document.querySelector("fp-table")!;
}

const rows = (el: Element): HTMLElement[] => [...el.querySelectorAll<HTMLElement>("fp-table-row")];
const head = (column: string): HTMLElement =>
  document.querySelector<HTMLElement>(`fp-table-head-cell[column="${column}"]`)!;
const check = (parent: Element): HTMLInputElement =>
  parent.querySelector('[data-fp-part="check"]')!;

test("exposes table roles, column settings and board row heights", async () => {
  const el = await make();
  expect(el.getAttribute("role")).toBe("table");
  expect(el.getAttribute("aria-label")).toBe("Tx");
  expect(el.querySelector('[data-fp-part="head"]')!.getAttribute("role")).toBe("row");
  expect(head("hash").getAttribute("role")).toBe("columnheader");
  expect(head("age").getAttribute("aria-sort")).toBe("descending");
  const cells = rows(el)[0]!.querySelectorAll('[role="cell"]');
  expect(cells.length).toBe(3);
  expect(cells[0]!.hasAttribute("data-mono")).toBe(true);
  expect(cells[0]!.querySelector("a")).toBeTruthy();
  expect(cells[1]!.getAttribute("data-align")).toBe("end");
  expect(cells[2]!.getAttribute("data-tone")).toBe("muted");
  expect(rows(el)[0]!.getBoundingClientRect().height).toBe(45);
  expect(head("amount").getBoundingClientRect().width).toBe(130);
  expect(cells[1]!.getBoundingClientRect().left).toBe(head("amount").getBoundingClientRect().left);
  el.density = "compact";
  await tick();
  expect(rows(el)[0]!.getBoundingClientRect().height).toBe(34);
});

test("hovering a row tints it and underlines its link", async () => {
  const el = await make();
  const row = rows(el)[1]!;
  await userEvent.hover(row);
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(getComputedStyle(row).backgroundColor).toBe(resolved("color", "var(--fp-ink-line)"));
  expect(getComputedStyle(row.querySelector("a")!).textDecorationLine).toBe("underline");
  await userEvent.unhover(row);
});

test("sorting emits the next direction, marks one column and can be canceled", async () => {
  const el = await make();
  const seen: unknown[] = [];
  el.addEventListener("table-sort", (event) => seen.push((event as CustomEvent).detail));
  const amount = (): HTMLButtonElement => head("amount").querySelector("button")!;
  await userEvent.click(amount());
  await tick();
  expect(head("amount").getAttribute("aria-sort")).toBe("ascending");
  expect(head("age").hasAttribute("aria-sort")).toBe(false);
  expect(head("amount").querySelector("fp-icon")!.getAttribute("name")).toBe("arrow-up");
  await userEvent.click(amount());
  await tick();
  expect(head("amount").querySelector("fp-icon")!.getAttribute("name")).toBe("arrow-down");
  expect(seen).toEqual([
    { column: "amount", direction: "ascending" },
    { column: "amount", direction: "descending" },
  ]);
  el.addEventListener("table-sort", (event) => event.preventDefault());
  await userEvent.click(amount());
  await tick();
  expect(head("amount").getAttribute("sort")).toBe("descending");
  expect(head("hash").querySelector("button")).toBeNull();
});

test("selection tracks rows and the header checkbox", async () => {
  const el = await make("selectable");
  const seen: string[][] = [];
  el.addEventListener("table-select", (event) => seen.push((event as CustomEvent).detail.values));
  const all = check(el.querySelector('[data-fp-part="head"]')!);
  await userEvent.click(check(rows(el)[0]!));
  await tick();
  expect(all.indeterminate).toBe(true);
  expect(rows(el)[0]!.hasAttribute("selected")).toBe(true);
  expect(rows(el)[0]!.hasAttribute("aria-selected")).toBe(false);
  await userEvent.click(all);
  await tick();
  expect(el.selection).toEqual(["a", "b"]);
  await userEvent.click(all);
  await tick();
  expect(seen).toEqual([["a"], ["a", "b"], []]);
  el.selectable = false;
  await tick();
  expect(el.querySelector('[data-fp-part="check"]')).toBeNull();
});

test("hide removes a column from the head and every row", async () => {
  const el = await make('hide="amount"');
  expect(getComputedStyle(head("amount")).display).toBe("none");
  const cell = rows(el)[0]!.querySelectorAll('[role="cell"]')[1]!;
  expect(getComputedStyle(cell).display).toBe("none");
  el.hide = "";
  await tick();
  expect(getComputedStyle(cell).display).not.toBe("none");
});

test("loading, empty and error replace the body", async () => {
  const el = await make("loading");
  expect(el.querySelectorAll('[data-fp-part="skeleton"] > div').length).toBe(4);
  expect(getComputedStyle(rows(el)[0]!).display).toBe("none");
  el.loading = false;
  el.error = "Could not load";
  await tick();
  expect(el.querySelector('[data-fp-part="skeleton"]')).toBeNull();
  expect(el.querySelector('[role="alert"]')!.textContent).toBe("Could not load");
  let retried = 0;
  el.addEventListener("table-retry", () => retried++);
  await userEvent.click(el.querySelector("fp-button button")!);
  expect(retried).toBe(1);
  el.error = "";
  for (const row of rows(el)) row.remove();
  await tick();
  expect(el.querySelector('[data-fp-part="text"]')!.textContent).toBe("No rows yet");
  expect(el.querySelector("fp-button")).toBeNull();
});

test("late rows are wired and reconnecting does not duplicate parts", async () => {
  await reducedMotion("reduce");
  const el = await make("selectable");
  el.insertAdjacentHTML(
    "beforeend",
    '<fp-table-row value="c"><span>c</span><span>3</span><span>soon</span></fp-table-row>',
  );
  await tick();
  const late = rows(el)[2]!;
  expect(late.querySelectorAll('[role="cell"]').length).toBe(4);
  el.remove();
  document.body.append(el);
  await tick();
  expect(el.querySelectorAll('[data-fp-part="head"]').length).toBe(1);
  expect(el.querySelectorAll("fp-table-head-cell").length).toBe(3);
  expect(late.querySelectorAll('[data-fp-part="check"]').length).toBe(1);
  expect(head("hash").textContent).toBe("Hash");
  expect(getComputedStyle(late).transitionDuration).toBe("0s");
  await reducedMotion("no-preference");
});

test("a hidden row takes no space", async () => {
  const el = await make();
  rows(el)[0]!.hidden = true;
  expect(rows(el)[0]!.getBoundingClientRect().height).toBe(0);
});
