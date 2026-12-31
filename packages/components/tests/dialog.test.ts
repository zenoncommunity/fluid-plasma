import { afterEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount } from "./overlay-helpers.ts";
import { resolved, tick } from "./styles.ts";

import { FpDialog } from "../src/components/dialog.ts";

FpDialog.define();

const MARKUP = `<fp-dialog heading="Send 120 ZNN?"><p>To z1qzal6</p><button slot="actions">Send</button></fp-dialog>`;

const dialog = (el: Element): HTMLDialogElement => el.querySelector("dialog")!;
const reasonsOf = (el: Element): string[] => {
  const reasons: string[] = [];
  el.addEventListener("dialog-close", (event) =>
    reasons.push((event as CustomEvent).detail.reason),
  );
  return reasons;
};

afterEach(() => document.body.replaceChildren());

test("a titled modal with body and actions on an ink surface", async () => {
  const el = await mount<FpDialog>(MARKUP);
  expect(dialog(el).open).toBe(false);
  el.show();
  await tick();
  expect(dialog(el).matches(":modal")).toBe(true);
  const title = el.querySelector('[data-fp-part="title"]')!;
  expect(dialog(el).getAttribute("aria-labelledby")).toBe(title.id);
  expect(el.querySelector('[data-fp-part="body"] > p')).not.toBeNull();
  expect(el.querySelector('[data-fp-part="actions"] > [slot="actions"]')).not.toBeNull();
  const style = getComputedStyle(dialog(el));
  expect(style.borderTopLeftRadius).toBe("32px");
  expect(style.borderTopWidth).toBe("0px");
  expect(style.boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)", dialog(el)));
});

test("Escape, the scrim and the close button each ask once and return focus", async () => {
  const el = await mount<FpDialog>(MARKUP);
  const opener = document.createElement("button");
  document.body.append(opener);
  const reasons = reasonsOf(el);
  const open = async (): Promise<void> => {
    opener.focus();
    el.show();
    await tick();
  };
  await open();
  await userEvent.keyboard("[Escape]");
  expect([dialog(el).open, document.activeElement === opener]).toEqual([false, true]);
  await open();
  dialog(el).dispatchEvent(
    new MouseEvent("click", { bubbles: true, detail: 1, clientX: 2, clientY: 2 }),
  );
  expect(dialog(el).open).toBe(false);
  await open();
  el.querySelector<HTMLButtonElement>('[data-fp-part="close"]')!.click();
  expect(dialog(el).open).toBe(false);
  expect(reasons).toEqual(["escape", "backdrop", "close"]);
});

test("dialog-close can be cancelled", async () => {
  const el = await mount<FpDialog>(MARKUP);
  el.addEventListener("dialog-close", (event) => event.preventDefault());
  el.show();
  await tick();
  await userEvent.keyboard("[Escape][Escape]");
  el.close();
  expect([el.open, dialog(el).open]).toEqual([true, true]);
});

test("busy blocks dismissal and an error is announced", async () => {
  const el = await mount<FpDialog>(MARKUP);
  const closed = vi.fn();
  el.addEventListener("dialog-close", closed);
  el.busy = true;
  el.show();
  await tick();
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(true);
  expect(closed).not.toHaveBeenCalled();
  expect(el.querySelector<HTMLButtonElement>('[data-fp-part="close"]')!.disabled).toBe(true);
  el.busy = false;
  el.error = "Not enough plasma";
  await tick();
  expect(el.querySelector('[role="alert"]')!.textContent).toBe("Not enough plasma");
  el.error = "";
  await tick();
  expect(el.querySelector('[role="alert"]')).toBeNull();
});

test("sizes and the destructive role", async () => {
  const el = await mount<FpDialog>(
    `<fp-dialog inline size="s" heading="Remove wallet?"></fp-dialog>`,
  );
  el.parentElement!.style.cssText = "width: 40rem; padding: 0";
  expect(getComputedStyle(dialog(el)).width).toBe("340px");
  el.size = "l";
  el.type = "destructive";
  await tick();
  expect(dialog(el).getAttribute("role")).toBe("alertdialog");
  expect(dialog(el).matches(":modal")).toBe(false);
});

test("moving an open dialog keeps it modal with one set of parts", async () => {
  const el = await mount<FpDialog>(MARKUP);
  el.show();
  await tick();
  const host = document.createElement("div");
  document.body.append(host);
  host.append(el);
  await tick();
  expect(el.querySelectorAll("dialog")).toHaveLength(1);
  expect(dialog(el).matches(":modal")).toBe(true);
});
