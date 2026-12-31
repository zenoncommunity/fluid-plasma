import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { resolved, settles, tick } from "./styles.ts";

import { FpCode } from "../src/components/code.ts";
FpCode.define();

async function make(attrs: Record<string, string> = {}, text = "npm i"): Promise<FpCode> {
  const el = document.createElement("fp-code") as FpCode;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.textContent = text;
  document.body.replaceChildren(el);
  await tick();
  return el;
}

const copy = (el: FpCode): HTMLButtonElement => el.querySelector<HTMLButtonElement>(".copy")!;

function clipboard(writeText: (text: string) => Promise<void>): void {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
}

test("a block is an ink squircle with the curved top light and no border", async () => {
  const el = await make({ language: "js" }, "const a = 1;\nconst b = 2;");
  const style = getComputedStyle(el);
  expect(style.backgroundColor).toBe(resolved("color", "var(--fp-ink)"));
  expect(style.color).toBe(resolved("color", "var(--fp-ink-text-strong)"));
  expect(style.borderTopWidth).toBe("0px");
  expect(style.borderTopLeftRadius).toBe(resolved("border-top-left-radius", "var(--fp-radius-l)"));
  expect(style.boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)"));
  expect(el.querySelector("code")!.textContent).toBe("const a = 1;\nconst b = 2;");
});

test("numbered blocks have one gutter line per code line", async () => {
  const el = await make({ numbered: "" }, "a\nb\nc");
  expect(el.querySelector(".gutter")!.textContent!.trim().split("\n")).toEqual(["1", "2", "3"]);
});

test("copy shows copied and fires code-copy", async () => {
  const el = await make({ type: "single" });
  let written = "";
  clipboard(async (text) => void (written = text));
  let events = 0;
  el.addEventListener("code-copy", () => events++);
  copy(el).click();
  await tick();
  expect(written).toBe("npm i");
  expect(events).toBe(1);
  expect(el.hasAttribute("data-copied")).toBe(true);
  expect(el.querySelector(".status")!.textContent).toBe("Copied");
});

test("a refused clipboard shows the failed state", async () => {
  const el = await make();
  clipboard(() => Promise.reject(new Error("denied")));
  copy(el).click();
  await tick();
  expect(el.hasAttribute("data-failed")).toBe(true);
  expect(el.hasAttribute("data-copied")).toBe(false);
  expect(el.querySelector(".status")!.textContent).toBe("Couldn't copy");
  expect(getComputedStyle(copy(el).querySelector('[name="warning"]')!).display).not.toBe("none");
});

test("the copy button shows the ink halo on keyboard focus", async () => {
  const el = await make({ type: "single" });
  const before = document.createElement("button");
  el.before(before);
  before.focus();
  for (let i = 0; i < 3 && document.activeElement !== copy(el); i++) {
    await userEvent.keyboard("[Tab]");
  }
  expect(document.activeElement).toBe(copy(el));
  await settles(
    () => getComputedStyle(copy(el)).boxShadow,
    resolved("box-shadow", "var(--fp-halo-ink-focus)"),
  );
});

test("long blocks collapse and expand", async () => {
  const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n");
  const el = await make({ rows: "5" }, lines);
  const more = el.querySelector<HTMLButtonElement>(".more")!;
  const collapsed = el.getBoundingClientRect().height;
  expect(more.getAttribute("aria-expanded")).toBe("false");
  await userEvent.click(page.elementLocator(more));
  await el.updateComplete;
  await expect.poll(() => el.getBoundingClientRect().height).toBeGreaterThan(collapsed);
  expect(el.querySelector(".more")!.getAttribute("aria-expanded")).toBe("true");
});

test("inline code sits on a page tint", async () => {
  const el = await make({ type: "inline" }, "fp-code");
  const code = el.querySelector("code")!;
  expect(getComputedStyle(code).backgroundColor).toBe(resolved("color", "var(--fp-silica-4)"));
  expect(getComputedStyle(el).display).toBe("inline");
  expect(el.querySelector("button")).toBeNull();
});
