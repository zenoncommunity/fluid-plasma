import { expect, test } from "vitest";

import { resolved } from "./styles.ts";

import { FpBadge } from "../src/components/badge.ts";
FpBadge.define();

function make(markup = "Live"): FpBadge {
  const el = document.createElement("fp-badge") as FpBadge;
  el.innerHTML = markup;
  document.body.appendChild(el);
  return el;
}

const STATUSES = ["success", "warning", "error", "info"] as const;

test("the host is the badge and keeps its authored children", () => {
  const el = make("Synced <b>now</b>");
  expect(el.shadowRoot).toBeNull();
  expect(el.querySelector("b")!.textContent).toBe("now");
  expect(el.textContent).toBe("Synced now");
  expect(getComputedStyle(el).display).toBe("inline-flex");
});

test("statuses bind the status tint and on-tint tokens", async () => {
  for (const status of STATUSES) {
    const el = make(status);
    el.status = status;
    await el.updateComplete;
    const style = getComputedStyle(el);
    expect(style.backgroundColor, status).toBe(
      resolved("background-color", `var(--fp-status-${status}-tint)`),
    );
    expect(style.color, status).toBe(resolved("color", `var(--fp-status-${status}-on-tint)`));
  }
});

test("solid appearance fills with the status color", async () => {
  for (const status of STATUSES) {
    const el = make(status);
    el.status = status;
    el.appearance = "solid";
    await el.updateComplete;
    expect(getComputedStyle(el).backgroundColor, status).toBe(
      resolved("background-color", `var(--fp-status-${status})`),
    );
  }
});

test("a neutral outline is transparent with a default border", async () => {
  const el = make("42");
  el.appearance = "outline";
  await el.updateComplete;
  const style = getComputedStyle(el);
  expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(style.borderTopColor).toBe(resolved("color", "var(--fp-border-default)"));
});

test("neutral tint is the default, as a squircle and never a pill", () => {
  const el = make("Draft");
  expect(el.status).toBe("neutral");
  expect(el.appearance).toBe("tint");
  const style = getComputedStyle(el);
  expect(style.backgroundColor).toBe(resolved("background-color", "var(--fp-silica-4)"));
  expect(style.color).toBe(resolved("color", "var(--fp-text-default)"));
  expect(style.borderTopLeftRadius).toBe(resolved("border-top-left-radius", "var(--fp-radius-s)"));
  expect(style.blockSize).toBe("22px");
});

test("icon and href keep the authored children", async () => {
  const el = make("Synced <b>now</b>");
  el.setAttribute("icon", "check");
  el.setAttribute("href", "#status");
  await el.updateComplete;
  const link = el.querySelector('a[data-fp-part="link"]')!;
  expect(link.getAttribute("href")).toBe("#status");
  expect(link.querySelector("b")!.textContent).toBe("now");
  expect(link.querySelector('fp-icon[data-fp-part="icon"]')!.getAttribute("name")).toBe("check");
  el.removeAttribute("href");
  el.removeAttribute("icon");
  await el.updateComplete;
  expect(el.querySelector("a")).toBeNull();
  expect(el.querySelector("fp-icon")).toBeNull();
  expect(el.textContent.trim()).toBe("Synced now");
});
