import { afterEach, expect, test, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { resolved, tick } from "./styles.ts";

import { FpMobileNav } from "../src/components/mobile-nav.ts";
FpMobileNav.define();

const MARKUP = `
  <span slot="brand">Zenon</span>
  <fp-sidebar-item href="#wallet" icon="key" current>Wallet</fp-sidebar-item>
  <details>
    <summary><fp-icon name="cube"></fp-icon>Explorer</summary>
    <fp-sidebar-item href="#momentums">Momentums</fp-sidebar-item>
    <fp-sidebar-item href="#tokens">Tokens</fp-sidebar-item>
  </details>
  <fp-sidebar-item href="#settings" icon="funnel">Settings</fp-sidebar-item>
  <button slot="footer" type="button">Connect wallet</button>`;

async function make(attrs: Record<string, string> = {}): Promise<FpMobileNav> {
  const el = document.createElement("fp-mobile-nav") as FpMobileNav;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = MARKUP;
  document.body.replaceChildren(el);
  await tick();
  return el;
}

const drawer = (el: Element): HTMLDialogElement => el.querySelector("dialog")!;

afterEach(async () => {
  document.body.replaceChildren();
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
});

test("closed by default, then a modal dialog that keeps its content", async () => {
  const el = await make();
  expect(drawer(el).open).toBe(false);
  el.show();
  await tick();
  expect(drawer(el).open).toBe(true);
  expect(drawer(el).matches(":modal")).toBe(true);
  expect(drawer(el).getAttribute("aria-label")).toBe("Menu");
  expect(drawer(el).querySelector('[data-fp-part="head"] > [slot="brand"]')).not.toBeNull();
  expect(drawer(el).querySelectorAll('[data-fp-part="body"] fp-sidebar-item')).toHaveLength(4);
  expect(drawer(el).querySelector('[data-fp-part="footer"] > [slot="footer"]')).not.toBeNull();
  expect(drawer(el).querySelector("hr")).toBeNull();
  const style = getComputedStyle(drawer(el));
  expect(style.inlineSize).toBe("288px");
  expect(style.borderTopLeftRadius).toBe("32px");
  expect(style.borderTopWidth).toBe("0px");
  expect(style.boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)"));
});

test("Escape, the close button and a link each close it once", async () => {
  const el = await make();
  const closed = vi.fn();
  el.addEventListener("nav-close", closed);
  el.show();
  await tick();
  await userEvent.keyboard("[Escape]");
  await tick();
  expect([el.open, drawer(el).open, closed.mock.calls.length]).toEqual([false, false, 1]);
  el.show();
  await tick();
  await userEvent.click(el.querySelector<HTMLButtonElement>('[data-fp-part="close"]')!);
  await tick();
  expect([el.open, drawer(el).open, closed.mock.calls.length]).toEqual([false, false, 2]);
  el.show();
  await tick();
  el.querySelector<HTMLAnchorElement>('a[href="#settings"]')!.click();
  await tick();
  expect([el.open, drawer(el).open, closed.mock.calls.length]).toEqual([false, false, 3]);
});

test("a click on the scrim closes it and a click on the panel does not", async () => {
  const el = await make();
  el.show();
  await tick();
  const box = drawer(el).getBoundingClientRect();
  const at = (clientX: number): void => {
    drawer(el).dispatchEvent(
      new MouseEvent("click", { bubbles: true, clientX, clientY: box.top + 5 }),
    );
  };
  at(box.left + 5);
  expect(el.open).toBe(true);
  at(box.right + 20);
  await tick();
  expect(el.open).toBe(false);
});

test("a section opens from the keyboard and shows its rows", async () => {
  const el = await make({ inline: "" });
  const details = el.querySelector("details")!;
  expect(details.open).toBe(false);
  details.querySelector("summary")!.focus();
  await userEvent.keyboard("[Enter]");
  expect(details.open).toBe(true);
  const sub = details.querySelector("fp-sidebar-item")!;
  expect(sub.getBoundingClientRect().height).toBeGreaterThanOrEqual(32);
  expect(getComputedStyle(sub).paddingLeft).toBe("24px");
});

test("inline shows the panel in the page without a modal or a close button", async () => {
  const el = await make({ inline: "" });
  expect(drawer(el).open).toBe(true);
  expect(drawer(el).matches(":modal")).toBe(false);
  expect(getComputedStyle(drawer(el)).position).toBe("static");
  expect(el.querySelector<HTMLButtonElement>('[data-fp-part="close"]')!.hidden).toBe(true);
  el.close();
  expect(drawer(el).open).toBe(true);
});

test("the slide in is dropped under reduced motion", async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  const el = await make();
  el.show();
  await tick();
  expect(getComputedStyle(drawer(el)).transitionProperty).toBe("none");
});

test("relabelling and new rows do not rebuild the drawer", async () => {
  const el = await make({ inline: "" });
  const dialog = drawer(el);
  el.label = "Main";
  const row = document.createElement("fp-sidebar-item");
  row.textContent = "Plasma";
  el.append(row);
  await tick();
  expect(drawer(el)).toBe(dialog);
  expect(dialog.getAttribute("aria-label")).toBe("Main");
  expect(row.parentElement!.getAttribute("data-fp-part")).toBe("body");
  expect(el.querySelectorAll('[data-fp-part="close"]')).toHaveLength(1);
});
