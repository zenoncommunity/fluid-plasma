import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { reducedMotion, resolved, settles, tick } from "./styles.ts";

import { FpLink } from "../src/components/link.ts";
FpLink.define();

async function make(attrs: Record<string, string> = {}): Promise<FpLink> {
  const el = document.createElement("fp-link") as FpLink;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.textContent = "transaction";
  const before = document.createElement("button");
  before.textContent = "before";
  document.body.replaceChildren(before, el);
  await el.updateComplete;
  return el;
}

const anchor = (el: Element): HTMLAnchorElement => el.querySelector("a")!;
const label = (el: Element): HTMLElement => el.querySelector('[data-fp-part="label"]')!;

test.each(["inline", "standalone", "external"])(
  "%s links render an anchor with the label",
  async (type) => {
    const el = await make({ type, href: "#tx" });
    expect(anchor(el).getAttribute("href")).toBe("#tx");
    expect(label(el).textContent).toBe("transaction");
    expect(el.querySelector("fp-icon")?.getAttribute("name") ?? null).toBe(
      type === "external" ? "link" : null,
    );
  },
);

test("inline and external are underlined at rest, standalone only on hover and focus", async () => {
  for (const type of ["inline", "external"]) {
    const el = await make({ type, href: "#tx" });
    expect(getComputedStyle(label(el)).textDecorationLine).toBe("underline");
    expect(getComputedStyle(label(el)).textDecorationColor).not.toBe("rgba(0, 0, 0, 0)");
  }
  const el = await make({ type: "standalone", href: "#tx" });
  expect(getComputedStyle(anchor(el)).fontWeight).toBe("600");
  expect(getComputedStyle(anchor(el)).blockSize).toBe("28px");
  expect(getComputedStyle(label(el)).textDecorationColor).toBe("rgba(0, 0, 0, 0)");
  await userEvent.hover(page.elementLocator(anchor(el)));
  await settles(
    () => getComputedStyle(anchor(el)).color,
    resolved("color", "var(--fp-accent-strong)"),
  );
  expect(getComputedStyle(label(el)).textDecorationColor).not.toBe("rgba(0, 0, 0, 0)");
  await userEvent.unhover(page.elementLocator(anchor(el)));
});

test("keyboard focus draws the page halo", async () => {
  const el = await make({ href: "#tx" });
  document.querySelector("button")!.focus();
  await userEvent.keyboard("[Tab]");
  expect(document.activeElement).toBe(anchor(el));
  await expect
    .poll(() => getComputedStyle(anchor(el)).boxShadow)
    .toBe(resolved("box-shadow", "var(--fp-halo-page-focus)"));
});

test("a disabled link has no href, leaves the tab order and reads as disabled", async () => {
  const el = await make({ href: "#tx", disabled: "" });
  expect(anchor(el).hasAttribute("href")).toBe(false);
  expect(anchor(el).getAttribute("role")).toBe("link");
  expect(anchor(el).getAttribute("aria-disabled")).toBe("true");
  expect(getComputedStyle(anchor(el)).color).toBe(resolved("color", "var(--fp-text-inactive)"));
});

test("target, rel and type survive re-renders", async () => {
  const el = await make({ href: "#a", target: "_blank", type: "external" });
  expect(anchor(el).getAttribute("target")).toBe("_blank");
  expect(anchor(el).getAttribute("rel")).toBe("noreferrer");
  el.href = "#b";
  await tick();
  expect(anchor(el).getAttribute("href")).toBe("#b");
  expect(anchor(el).getAttribute("target")).toBe("_blank");
  expect(el.querySelectorAll("a")).toHaveLength(1);
  expect(el.querySelectorAll("fp-icon svg")).toHaveLength(1);
  el.type = "inline";
  await tick();
  expect(el.querySelector("fp-icon")).toBeNull();
  expect(label(el).textContent).toBe("transaction");
});

test("reduced motion drops the transition", async () => {
  const el = await make({ href: "#tx" });
  const target = anchor(el);
  expect(getComputedStyle(target).transitionProperty).not.toBe("none");
  await reducedMotion("reduce");
  try {
    expect(getComputedStyle(target).transitionProperty).toBe("none");
  } finally {
    await reducedMotion("no-preference");
  }
});
