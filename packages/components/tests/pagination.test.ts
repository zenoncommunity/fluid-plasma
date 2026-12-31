import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { reducedMotion, tick } from "./styles.ts";

import { FpPageButton, FpPagination } from "../src/components/pagination.ts";
FpPageButton.define();
FpPagination.define();

async function make(attributes: string): Promise<FpPagination> {
  document.body.innerHTML = `<fp-pagination ${attributes}></fp-pagination>`;
  await tick();
  return document.querySelector("fp-pagination")!;
}

const shape = (el: Element): string =>
  [...el.querySelector('[data-fp-part="controls"]')!.children]
    .map((node) => {
      const part = node.getAttribute("data-fp-part");
      if (part === "summary" || part === "dots") return part;
      if (part === "gap") return "…";
      const content = node.getAttribute("content")!;
      return content === "number" ? node.getAttribute("page") : content[0];
    })
    .join(" ");
const summary = (el: Element): string =>
  el.querySelector('[data-fp-part="summary"] > [data-fp-part="text"]')!.textContent!;
const button = (label: string): HTMLButtonElement =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;

test("first, middle and last pages keep the same number of slots", async () => {
  const el = await make('total="240" page="1"');
  expect(shape(el)).toBe("p 1 2 3 … 24 n");
  expect(el.querySelector('[data-fp-part="summary"]')).toBeNull();
  expect(button("Previous page").disabled).toBe(true);
  el.page = 3;
  await tick();
  expect(shape(el)).toBe("p 1 … 3 … 24 n");
  el.page = 24;
  await tick();
  expect(shape(el)).toBe("p 1 … 22 23 24 n");
  expect(button("Next page").disabled).toBe(true);
  expect(button("Page 24").getAttribute("aria-current")).toBe("page");
});

test("loading, empty and unknown totals", async () => {
  const loading = await make('total="240" loading');
  expect(shape(loading)).toBe("p 1 2 3 … 24 n");
  expect(loading.getAttribute("aria-busy")).toBe("true");
  expect([...loading.querySelectorAll("button")].every((node) => node.disabled)).toBe(true);
  const simple = await make('total="240" loading controls="simple"');
  expect(shape(simple)).toBe("p summary n");
  expect(simple.querySelector('[data-fp-part="summary"] fp-spinner')).not.toBeNull();
  const empty = await make('total="0"');
  expect(summary(empty)).toBe("No results");
  expect(shape(empty)).toBe("p summary n");
  expect(button("Next page").disabled).toBe(true);
  const unknown = await make('page="3"');
  expect(summary(unknown)).toBe("21 to 30");
  expect(button("Next page").disabled).toBe(false);
  unknown.end = true;
  await tick();
  expect(button("Next page").disabled).toBe(true);
});

test("clicks move the page, keep focus and can be canceled", async () => {
  const el = await make('total="240" page="1"');
  const seen: number[] = [];
  el.addEventListener("page-change", (event) => seen.push((event as CustomEvent).detail.page));
  await userEvent.click(button("Next page"));
  await tick();
  expect(el.page).toBe(2);
  expect(document.activeElement).toBe(button("Next page"));
  await userEvent.click(button("Page 24"));
  await tick();
  expect(el.page).toBe(24);
  expect(seen).toEqual([2, 24]);
  el.addEventListener("page-change", (event) => event.preventDefault());
  await userEvent.click(button("Previous page"));
  await tick();
  expect(el.page).toBe(24);
});

test("each variant puts its indicator between the arrows", async () => {
  const count = await make('total="240" page="3" variant="count"');
  expect([shape(count), summary(count)]).toEqual(["p summary n", "21 to 30 of 240"]);
  const simple = await make('total="240" page="3" controls="simple"');
  expect([shape(simple), summary(simple)]).toEqual(["p summary n", "21 to 30 of 240"]);
  const compact = await make('total="240" page="3" variant="compact"');
  expect(summary(compact)).toBe("Page 3 of 24");
  const dots = await make('total="40" page="2" variant="dots"');
  expect(shape(dots)).toBe("p dots n");
  expect(dots.querySelectorAll('[role="radio"]')).toHaveLength(4);
  expect(button("Page 2").getAttribute("aria-checked")).toBe("true");
  dots.variant = "pages";
  await tick();
  expect(shape(dots)).toBe("p 1 2 3 4 n");
});

test("the indicator stays on the arrows' row in narrow and wide containers", async () => {
  for (const width of [240, 900]) {
    document.body.innerHTML = `<div style="inline-size:${width}px"><fp-pagination variant="count" total="240" page="2"></fp-pagination></div>`;
    await tick();
    const previous = button("Previous page").getBoundingClientRect();
    const next = button("Next page").getBoundingClientRect();
    const text = document.querySelector('[data-fp-part="summary"]')!.getBoundingClientRect();
    expect(text.top).toBe(previous.top);
    expect(Math.round(text.left - previous.right)).toBe(4);
    expect(Math.round(next.left - text.right)).toBe(4);
  }
});

test("the row count reads in order on a right-to-left page", async () => {
  const el = await make('total="240" page="3" variant="count" dir="rtl"');
  const text = el.querySelector('[data-fp-part="text"]')!.firstChild!;
  const left = (offset: number) => {
    const range = document.createRange();
    range.setStart(text, offset);
    range.setEnd(text, offset + 1);
    return range.getBoundingClientRect().left;
  };
  expect(left(0)).toBeLessThan(left(3));
  expect(button("Previous page").getBoundingClientRect().left).toBeGreaterThan(
    button("Next page").getBoundingClientRect().left,
  );
});

test("many dots wrap between the arrows", async () => {
  document.body.innerHTML = `<div style="inline-size:240px"><fp-pagination variant="dots" total="160"></fp-pagination></div>`;
  await tick();
  const previous = button("Previous page").getBoundingClientRect();
  const next = button("Next page").getBoundingClientRect();
  const dots = document.querySelector('[data-fp-part="dots"]')!.getBoundingClientRect();
  expect(next.top).toBe(previous.top);
  expect(dots.height).toBeGreaterThan(32);
  expect(dots.left).toBeGreaterThanOrEqual(previous.right);
  expect(dots.right).toBeLessThanOrEqual(next.left);
});

test.each(["pages", "count", "compact", "dots"])(
  "paging %s does not move the arrows",
  async (variant) => {
    const el = await make(`total="240" variant="${variant}"`);
    const places = new Set<string>();
    for (const page of [1, 2, 3, 4, 10, 11, 23, 24]) {
      el.page = page;
      await tick();
      const lefts = ["Previous page", "Next page"].map((name) =>
        button(name).getBoundingClientRect().left.toFixed(1),
      );
      places.add(lefts.join(" "));
    }
    expect([...places]).toHaveLength(1);
  },
);

test("arrow keys, Home and End choose a dot, mirrored right to left", async () => {
  const el = await make('total="40" variant="dots"');
  const seen: number[] = [];
  el.addEventListener("page-change", (event) => seen.push((event as CustomEvent).detail.page));
  button("Page 1").focus();
  await userEvent.keyboard("{ArrowRight}{End}{ArrowRight}{Home}{ArrowLeft}");
  await tick();
  expect(seen).toEqual([2, 4, 1, 4]);
  expect(document.activeElement).toBe(button("Page 4"));
  expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  expect(el.querySelector('[data-fp-part="status"]')!.textContent).toBe("Page 4 of 4");
  el.dir = "rtl";
  await userEvent.keyboard("{ArrowRight}");
  await tick();
  expect(el.page).toBe(3);
});

test("focus stays in the pager when an arrow runs out", async () => {
  const el = await make('total="20" variant="count"');
  await userEvent.click(button("Next page"));
  await tick();
  expect(el.page).toBe(2);
  expect(document.activeElement).toBe(button("Previous page"));
});

test("the marker sits on the current page or dot", async () => {
  await reducedMotion("reduce");
  const el = await make('total="40" page="2"');
  const offset = async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const path = el.querySelector('[data-fp-part="marker"] path')!.getBoundingClientRect();
    const on = el
      .querySelector('fp-page-button[selected] button, [aria-checked="true"]')!
      .getBoundingClientRect();
    return [path.width, Math.round(path.left + path.width / 2 - on.left - on.width / 2)];
  };
  expect(await offset()).toEqual([32, 0]);
  el.variant = "dots";
  await tick();
  expect(await offset()).toEqual([8, 0]);
  el.variant = "count";
  await tick();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(el.querySelector('[data-fp-part="marker"]')).toBeNull();
  await reducedMotion("no-preference");
});

test("buttons are 32px rounds and reconnecting does not duplicate controls", async () => {
  await reducedMotion("reduce");
  const el = await make('total="30"');
  const rect = button("Page 1").getBoundingClientRect();
  expect([rect.width, rect.height]).toEqual([32, 32]);
  expect(getComputedStyle(button("Page 1")).transitionDuration).toBe("0s");
  el.remove();
  document.body.append(el);
  await tick();
  expect(shape(el)).toBe("p 1 2 3 n");
  await reducedMotion("no-preference");
});
