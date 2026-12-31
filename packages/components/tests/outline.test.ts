import { expect, test } from "vitest";
import { page } from "vitest/browser";

import { tick } from "./styles.ts";

import { FpOutline } from "../src/components/outline.ts";
FpOutline.define();

const SECTIONS = ["Scales", "Accent ramps", "Ink surfaces", "Halos"];

function article(): HTMLElement {
  const main = document.createElement("div");
  main.id = "doc";
  main.innerHTML = `${SECTIONS.map(
    (name, i) =>
      `<h${i === 2 ? 3 : 2}>${name}</h${i === 2 ? 3 : 2}><div style="height: 900px"></div>`,
  ).join("")}<div data-outline-skip><h2>Inside a demo</h2></div>`;
  return main;
}

async function setup(markup: string): Promise<{ el: FpOutline; main: HTMLElement }> {
  await page.viewport(1280, 700);
  window.scrollTo(0, 0);
  const main = article();
  const holder = document.createElement("div");
  holder.innerHTML = markup;
  const el = holder.firstElementChild as FpOutline;
  el.style.cssText = "position: fixed; top: 0; right: 0; width: 200px";
  document.body.replaceChildren(main, el);
  await tick();
  return { el, main };
}

const links = (el: FpOutline): HTMLAnchorElement[] => [...el.querySelectorAll("a")];
const current = (el: FpOutline): string =>
  el.querySelector("a[aria-current]")?.textContent?.trim() ?? "";

test("for lists the container's h2 and h3, assigns ids and skips demos", async () => {
  const { el, main } = await setup(`<fp-outline for="#doc"></fp-outline>`);
  expect(links(el).map((link) => link.textContent)).toEqual(SECTIONS);
  expect(links(el).map((link) => link.dataset.level)).toEqual(["2", "2", "3", "2"]);
  expect(main.querySelector("h2")!.id).toBe("scales");
  expect(links(el)[1]!.getAttribute("href")).toBe("#accent-ramps");
  expect(el.getAttribute("role")).toBe("navigation");
  const title = el.querySelector('[data-fp-part="title"]')!;
  expect(el.getAttribute("aria-labelledby")).toBe(title.id);
  expect(title.textContent).toBe("On this page");
});

test("the bead rail mounts and follows scrolling", async () => {
  const { el, main } = await setup(`<fp-outline for="#doc"></fp-outline>`);
  const canvas = el.querySelector("canvas")!;
  expect(canvas.getAttribute("data-fp-motion")).toBe("liquid-outline");
  expect(canvas.getAttribute("aria-hidden")).toBe("true");
  expect(canvas.getBoundingClientRect().height).toBeGreaterThan(80);
  expect(current(el)).toBe("Scales");
  main.querySelectorAll("h2, h3")[1]!.scrollIntoView();
  await expect.poll(() => current(el)).toBe("Accent ramps");
  window.scrollTo(0, document.documentElement.scrollHeight);
  await expect.poll(() => current(el)).toBe("Halos");
});

test("clicking a link selects it at once", async () => {
  const { el } = await setup(`<fp-outline for="#doc"></fp-outline>`);
  links(el)[2]!.click();
  expect(current(el)).toBe("Ink surfaces");
  expect(el.querySelectorAll("a[aria-current]")).toHaveLength(1);
});

test("authored links work without for", async () => {
  const { el } = await setup(
    `<fp-outline label="Contents"><a href="#scales">One</a><a href="#halos" data-level="3">Two</a></fp-outline>`,
  );
  expect(links(el)).toHaveLength(2);
  expect(el.querySelector('[data-fp-part="title"]')!.textContent).toBe("Contents");
  expect(current(el)).toBe("One");
});

test("new headings are picked up and an empty outline hides", async () => {
  const { el, main } = await setup(`<fp-outline for="#doc"></fp-outline>`);
  main.insertAdjacentHTML("beforeend", "<h2>Appendix</h2>");
  await expect.poll(() => links(el).length).toBe(SECTIONS.length + 1);
  main.replaceChildren();
  await expect.poll(() => el.hasAttribute("data-empty")).toBe(true);
  expect(getComputedStyle(el).display).toBe("none");
});

test("disconnecting removes the canvas and stops following", async () => {
  const { el, main } = await setup(`<fp-outline for="#doc"></fp-outline>`);
  el.remove();
  expect(el.querySelector("canvas")).toBeNull();
  main.insertAdjacentHTML("beforeend", "<h2>Later</h2>");
  await tick();
  expect(links(el)).toHaveLength(SECTIONS.length);
});
