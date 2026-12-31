import { expect, test } from "vitest";

import "@znn/fp-icons";

import { resolved, tick } from "./styles.ts";

import { FpKeyValueList, FpKeyValueRow } from "../src/components/key-value-list.ts";
FpKeyValueRow.define();
FpKeyValueList.define();

async function make(rows: string, layout = "inline"): Promise<FpKeyValueList> {
  document.body.innerHTML = `<fp-key-value-list layout="${layout}">${rows}</fp-key-value-list>`;
  await tick();
  return document.querySelector("fp-key-value-list")!;
}

const value = (label: string): HTMLElement =>
  document.querySelector<HTMLElement>(`fp-key-value-row[label="${label}"] dd`)!;

test("each state renders its own value content", async () => {
  await make(`
    <fp-key-value-row label="A" value="1"></fp-key-value-row>
    <fp-key-value-row label="B" value="2" href="/two"></fp-key-value-row>
    <fp-key-value-row label="C" value="ab…yz" full="abcdefyz" copy></fp-key-value-row>
    <fp-key-value-row label="D" value="4" footnote="Confirmed"></fp-key-value-row>
    <fp-key-value-row label="E" unavailable></fp-key-value-row>
    <fp-key-value-row label="F" loading></fp-key-value-row>`);
  expect(value("A").textContent).toBe("1");
  expect(value("B").querySelector("a")!.getAttribute("href")).toBe("/two");
  expect(value("C").querySelector("fp-copy-text")!.getAttribute("value")).toBe("abcdefyz");
  expect(value("D").querySelector("small")!.textContent).toBe("Confirmed");
  expect(value("E").textContent).toBe("Unavailable");
  expect(value("F").getAttribute("aria-busy")).toBe("true");
  expect(value("F").querySelector('[data-fp-part="bone"]')).toBeTruthy();
});

test("the list sets the layout on rows, including late ones", async () => {
  const el = await make('<fp-key-value-row label="A" value="1"></fp-key-value-row>', "stacked");
  const late = document.createElement("fp-key-value-row");
  late.setAttribute("label", "Z");
  el.append(late);
  await tick();
  expect(late.getAttribute("layout")).toBe("stacked");
  const row = el.querySelector('[data-fp-part="row"]')!;
  expect(getComputedStyle(row).gridTemplateColumns.split(" ").length).toBe(1);
  el.layout = "inline";
  await tick();
  expect(getComputedStyle(row).gridTemplateColumns.startsWith("180px")).toBe(true);
});

test("rows are 43px with a subtle hairline and update in place", async () => {
  await make('<fp-key-value-row label="A" value="1"></fp-key-value-row>');
  const row = document.querySelector<FpKeyValueRow>("fp-key-value-row")!;
  expect(Math.round(row.getBoundingClientRect().height)).toBe(43);
  expect(getComputedStyle(row).borderBlockEndColor).toBe(
    resolved("color", "var(--fp-border-subtle)"),
  );
  row.value = "2";
  await tick();
  expect(value("A").textContent).toBe("2");
  expect(row.querySelectorAll("dl").length).toBe(1);
});

test("moving the list keeps one of each part", async () => {
  const el = await make('<fp-key-value-row label="A" value="1" copy></fp-key-value-row>');
  const box = document.createElement("div");
  document.body.append(box);
  box.append(el);
  await tick();
  expect(el.querySelectorAll("dl").length).toBe(1);
  expect(el.querySelectorAll("fp-copy-text").length).toBe(1);
  expect(el.querySelectorAll("fp-copy-text button").length).toBe(1);
});
