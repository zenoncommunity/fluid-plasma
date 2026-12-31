import { afterEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpLightbox } from "../src/components/lightbox.ts";
import { FpOverlay } from "../src/components/overlay.ts";

FpLightbox.define();
FpOverlay.define();

const picture = (fill: string): string =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="440" height="290"><rect width="440" height="290" fill="${fill}"/></svg>`)}`;

const GALLERY = `<fp-lightbox>
  <figure><img src="${picture("gray")}" alt="Rack"><figcaption>Rack view</figcaption></figure>
  <img src="${picture("silver")}" alt="Front" data-caption="Front view">
  <img src="${picture("black")}" alt="Back">
</fp-lightbox>`;

const dialog = (el: Element): HTMLDialogElement => el.querySelector("dialog")!;
const part = (el: Element, name: string): HTMLElement =>
  el.querySelector(`[data-fp-part="${name}"]`)!;
const current = (el: Element): string => {
  const node = el.querySelector("[data-current]")!;
  return (node.querySelector("img") ?? node).getAttribute("alt")!;
};

afterEach(() => document.body.replaceChildren());

async function open(markup = GALLERY): Promise<FpLightbox> {
  const el = await mount<FpLightbox>(markup);
  el.show();
  await until(() => el.getAttribute("data-state") === "ready");
  return el;
}

test("modal viewer with caption, count and no previous on the first picture", async () => {
  const el = await open();
  expect(dialog(el).matches(":modal")).toBe(true);
  expect(dialog(el).getAttribute("aria-label")).toBe("Media viewer");
  expect(part(el, "caption").textContent).toBe("Rack view");
  expect(part(el, "count").textContent).toBe("1 of 3");
  expect(part(el, "previous").hidden).toBe(true);
  expect(part(el, "next").hidden).toBe(false);
});

test("arrows, Home and End move and report the index", async () => {
  const el = await open();
  const changed = vi.fn();
  el.addEventListener("lightbox-change", (event) => changed((event as CustomEvent).detail.index));
  await userEvent.keyboard("[ArrowRight]");
  expect([current(el), part(el, "caption").textContent]).toEqual(["Front", "Front view"]);
  await userEvent.keyboard("[End]");
  expect([current(el), part(el, "next").hidden]).toEqual(["Back", true]);
  await userEvent.keyboard("[ArrowRight][Home]");
  expect(current(el)).toBe("Rack");
  expect(changed.mock.calls.map(([index]) => index)).toEqual([1, 2, 0]);
});

test("zoom hides the chrome and arrows pan in place of paging", async () => {
  const el = await open();
  await userEvent.keyboard("+");
  await tick();
  expect([el.zoomed, part(el, "next").hidden, part(el, "caption").hidden]).toEqual([
    true,
    true,
    true,
  ]);
  expect(part(el, "zoom").getAttribute("aria-label")).toBe("Zoom out");
  await userEvent.keyboard("[ArrowRight]");
  expect(current(el)).toBe("Rack");
  await userEvent.keyboard("-");
  expect(el.zoomed).toBe(false);
});

test("Escape closes it and a single picture has no paging", async () => {
  const el = await open(`<fp-lightbox><img src="${picture("gray")}" alt="Only"></fp-lightbox>`);
  expect([part(el, "previous").hidden, part(el, "next").hidden, part(el, "count").hidden]).toEqual([
    true,
    true,
    true,
  ]);
  await userEvent.keyboard("[Escape]");
  expect(dialog(el).open).toBe(false);
});

test("a picture still loading shows a spinner and only the close button", async () => {
  const el = await mount<FpLightbox>(`<fp-lightbox inline><img alt="Slow"></fp-lightbox>`);
  const image = el.querySelector("img")!;
  Object.defineProperty(image, "complete", { configurable: true, get: () => false });
  el.label = "Pictures";
  await tick();
  expect(el.getAttribute("data-state")).toBe("loading");
  expect(el.querySelector("fp-spinner")).not.toBeNull();
  expect(part(el, "zoom").hidden).toBe(true);
  Object.defineProperty(image, "complete", { configurable: true, get: () => true });
  image.dispatchEvent(new Event("load"));
  expect(el.querySelector("fp-spinner")).toBeNull();
});

const OVERLAY = `<fp-overlay style="width:280px;height:180px"><img src="${picture("gray")}" alt="Node"><button slot="actions" type="button">Open</button></fp-overlay>`;

test("overlay actions show on keyboard focus", async () => {
  const el = await mount<FpOverlay>(OVERLAY);
  const actions = part(el, "actions");
  await until(() => getComputedStyle(actions).opacity === "0");
  await userEvent.tab();
  await until(() => getComputedStyle(actions).opacity === "1");
  expect(part(el, "scrim").getAttribute("aria-hidden")).toBe("true");
});

test("overlay covers its surface when centred and blocks actions while loading", async () => {
  const el = await mount<FpOverlay>(OVERLAY);
  expect(getComputedStyle(part(el, "scrim")).height).toBe("76px");
  el.position = "center";
  el.loading = true;
  await tick();
  expect(getComputedStyle(part(el, "scrim")).height).toBe("180px");
  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(part(el, "actions").inert).toBe(true);
  expect(el.querySelector("fp-spinner")).not.toBeNull();
  el.loading = false;
  await tick();
  expect(el.querySelector("fp-spinner")).toBeNull();
  expect(part(el, "actions").inert).toBe(false);
});
