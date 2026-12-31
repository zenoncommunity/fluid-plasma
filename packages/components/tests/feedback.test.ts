import { expect, test } from "vitest";

import "@znn/fp-icons";

import { FpBanner } from "../src/components/banner.ts";
import { FpButton } from "../src/components/button.ts";
import { FpEmpty } from "../src/components/empty.ts";
import { FpSkeleton } from "../src/components/skeleton.ts";
import { FpToast } from "../src/components/toast.ts";
import { moving, still, until } from "./overlay-helpers.ts";
import { reducedMotion, resolved, tick } from "./styles.ts";

FpBanner.define();
FpButton.define();
FpEmpty.define();
FpSkeleton.define();
FpToast.define();

async function mount<T extends Element>(markup: string): Promise<T> {
  document.body.innerHTML = markup;
  await tick();
  return document.body.firstElementChild as T;
}

const part = (el: Element, name: string): HTMLElement | null =>
  el.querySelector(`[data-fp-part="${name}"]`);

test("toast statuses pick a glyph, an ink color and a live role", async () => {
  for (const [status, glyph, token, role] of [
    ["neutral", "info", "--fp-ink-text", "status"],
    ["info", "info", "--fp-ink-info", "status"],
    ["success", "check-circle", "--fp-ink-success", "status"],
    ["warning", "warning", "--fp-ink-warning", "alert"],
    ["error", "x-circle", "--fp-ink-error", "alert"],
  ]) {
    const el = await mount<FpToast>(`<fp-toast status="${status}" heading="Sent"></fp-toast>`);
    const icon = part(el, "glyph")!;
    expect(icon.getAttribute("name")).toBe(glyph);
    expect(getComputedStyle(icon).color).toBe(resolved("color", `var(${token})`));
    expect(el.getAttribute("role")).toBe(role);
  }
});

test("a loading toast carries the pair spinner and swaps back to a glyph", async () => {
  const el = await mount<FpToast>('<fp-toast status="loading" heading="Sending"></fp-toast>');
  expect(el.querySelector("fp-spinner")!.getAttribute("variant")).toBe("pair");
  expect(el.getAttribute("aria-busy")).toBe("true");
  el.status = "success";
  await tick();
  expect(el.querySelector("fp-spinner")).toBeNull();
  expect(part(el, "glyph")!.getAttribute("name")).toBe("check-circle");
});

test("toast layout follows its content and keeps the action through updates", async () => {
  const el = await mount<FpToast>(
    '<fp-toast heading="Sent" description="To z1" count="3"><fp-button slot="action">View</fp-button></fp-toast>',
  );
  const action = el.querySelector("fp-button")!;
  expect(action.parentElement).toBe(part(el, "action"));
  expect([...part(el, "row")!.children].map((node) => node.getAttribute("data-fp-part"))).toEqual([
    "glyph",
    "heading",
    "count",
    "action",
    "close",
  ]);
  el.heading = "Sent again";
  el.description = "";
  await tick();
  expect(el.querySelector("fp-button")).toBe(action);
  expect(part(el, "description")).toBeNull();
  await expect.poll(() => el.getBoundingClientRect().width).toBe(360);
});

test("the close button hides the toast unless dismissal is cancelled", async () => {
  const el = await mount<FpToast>('<fp-toast heading="Sent"></fp-toast>');
  const cancel = (event: Event): void => event.preventDefault();
  el.addEventListener("toast-dismiss", cancel);
  part(el, "close")!.click();
  expect(el.hidden).toBe(false);
  el.removeEventListener("toast-dismiss", cancel);
  part(el, "close")!.click();
  expect(el.hidden).toBe(true);
  expect(getComputedStyle(el).display).toBe("none");
  el.hidden = false;
  el.persistent = true;
  await tick();
  expect(part(el, "close")).toBeNull();
});

test("banner tints by status and drops the description at size s", async () => {
  const el = await mount<FpBanner>(
    '<fp-banner status="error" heading="Down" description="Old data." dismissible></fp-banner>',
  );
  expect(el.getAttribute("role")).toBe("alert");
  expect(getComputedStyle(el).backgroundColor).toBe(
    resolved("background-color", "var(--fp-status-error-tint)"),
  );
  expect(getComputedStyle(el).borderTopWidth).toBe("0px");
  expect(part(el, "description")!.textContent).toBe("Old data.");
  el.size = "s";
  el.status = "neutral";
  await tick();
  expect(part(el, "description")).toBeNull();
  expect(el.getAttribute("role")).toBe("status");
  let fired = 0;
  el.addEventListener("banner-dismiss", () => fired++);
  part(el, "close")!.click();
  expect(fired).toBe(1);
  expect(el.hidden).toBe(true);
});

test("banner adopts an action added after it connected", async () => {
  const el = await mount<FpBanner>('<fp-banner heading="Syncing"></fp-banner>');
  expect(part(el, "action")).toBeNull();
  const button = document.createElement("fp-button");
  button.setAttribute("slot", "action");
  el.append(button);
  await tick();
  expect(button.parentElement).toBe(part(el, "action"));
  expect(el.lastElementChild).toBe(part(el, "action"));
});

test("skeleton builds each shape and hides itself unless labelled", async () => {
  const el = await mount<FpSkeleton>("<fp-skeleton></fp-skeleton>");
  for (const [type, bones] of [
    ["line", 1],
    ["text", 3],
    ["avatar-row", 3],
    ["table-row", 4],
    ["tile", 3],
    ["card", 3],
  ] as const) {
    el.type = type;
    await tick();
    expect(el.querySelectorAll('[data-fp-part="bone"]').length).toBe(bones);
  }
  expect(el.getAttribute("aria-hidden")).toBe("true");
  el.label = "Loading blocks";
  await tick();
  expect(el.getAttribute("aria-hidden")).toBeNull();
  expect(el.getAttribute("role")).toBe("status");
  expect(getComputedStyle(el).borderTopWidth).toBe("0px");
});

test("skeleton shimmer stops under reduced motion", async () => {
  await reducedMotion("no-preference");
  const el = await mount<FpSkeleton>("<fp-skeleton shimmer></fp-skeleton>");
  const bone = part(el, "bone")!;
  expect(getComputedStyle(bone, "::after").animationName).toBe("fp-skeleton-sweep");
  await reducedMotion("reduce");
  expect(getComputedStyle(bone, "::after").animationName).toBe("fp-skeleton-pulse");
  await reducedMotion("no-preference");
});

test("empty shows its next step and only the heading at size s", async () => {
  const el = await mount<FpEmpty>(
    '<fp-empty heading="No transactions yet" description="Receive ZNN." command="znn-cli receive"><fp-button slot="action">Receive</fp-button></fp-empty>',
  );
  expect(part(el, "glyph")!.getAttribute("name")).toBe("cube");
  expect(el.querySelector("fp-copy-text")!.getAttribute("value")).toBe("znn-cli receive");
  expect(el.querySelector("fp-button")!.parentElement).toBe(part(el, "action"));
  expect(el.lastElementChild).toBe(part(el, "action"));
  el.size = "s";
  await tick();
  expect(part(el, "description")).toBeNull();
  expect(part(el, "command")).toBeNull();
  expect(el.getBoundingClientRect().width).toBe(280);
});

test.each([
  ["moving", moving],
  ["reduced motion", still],
])("skeleton shimmer pauses off screen under %s", async (_, emulate) => {
  await emulate();
  const el = await mount<FpSkeleton>("<fp-skeleton shimmer></fp-skeleton>");
  const state = (): string =>
    getComputedStyle(el.querySelector('[data-fp-part="bone"]')!, "::after").animationPlayState;
  await until(() => state() === "running");
  el.style.marginTop = "300vh";
  await until(() => state() === "paused");
  el.style.marginTop = "0";
  await until(() => state() === "running");
});
