import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { allRules, resolved, settles, tick } from "./styles.ts";

import { FpButton } from "../src/components/button.ts";
import { FP_HYDRATED } from "../src/runtime/fp-base.ts";
FpButton.define();

const warnings: string[] = [];
console.warn = (msg: unknown) => warnings.push(String(msg));

let seq = 0;

function make(attrs: Record<string, string> = {}, text = ""): FpButton {
  const el = document.createElement("fp-button") as FpButton;
  el.id = `fpb-${++seq}`;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  if (text) el.textContent = text;
  document.body.appendChild(el);
  return el;
}

function inner(el: FpButton): HTMLButtonElement {
  const btn = el.querySelector("button");
  if (!(btn instanceof HTMLButtonElement)) throw new Error("inner button missing");
  return btn;
}

function bg(el: HTMLButtonElement): string {
  return getComputedStyle(el).backgroundColor;
}

function color(value: string, parent?: Element): string {
  return resolved("color", value, parent);
}

test("light-DOM Button renders a native button into the host (no shadow root)", () => {
  const el = make();
  expect(el.shadowRoot).toBeNull();
  expect(inner(el).textContent?.trim()).toBe("");
  expect(el.querySelector("button > span"), "no empty label wrapper").toBeNull();
});

test("text property renders as button text and is escaped", async () => {
  const el = make();
  el.text = "Go <now>";
  await el.updateComplete;
  expect(inner(el).textContent?.trim()).toBe("Go <now>");
  expect(inner(el).querySelector("now")).toBeNull();
});

test("prerendered light-DOM markup survives connect (HTML-first hydration)", () => {
  const host = document.createElement("fp-button") as FpButton;
  host.innerHTML = "<button type='button'>Go</button>";
  document.body.appendChild(host);
  expect(inner(host).textContent?.trim(), "content preserved").toBe("Go");
  expect(host.querySelectorAll("button")).toHaveLength(1);
  expect(host.getAttribute(FP_HYDRATED), "hydrated attribute after connect").toBe("");
});

test("attribute reflects to property and back", () => {
  const el = make();
  el.setAttribute("variant", "secondary");
  expect(el.variant).toBe("secondary");
  el.variant = "ghost";
  expect(el.getAttribute("variant")).toBe("ghost");
  el.setAttribute("size", "l");
  expect(el.size).toBe("l");
  el.setAttribute("type", "submit");
  expect(el.type).toBe("submit");
});

test("inner button carries type, name, and value for submitter semantics", async () => {
  const el = make({ type: "submit", name: "go", value: "1" });
  await el.updateComplete;
  const btn = inner(el);
  expect(btn.type).toBe("submit");
  expect(btn.name).toBe("go");
  expect(btn.value).toBe("1");
});

test("disabled prop renders the disabled attribute only when true", async () => {
  const el = make();
  el.disabled = true;
  await el.updateComplete;
  expect(inner(el).hasAttribute("disabled")).toBe(true);
  el.disabled = false;
  await el.updateComplete;
  expect(inner(el).hasAttribute("disabled")).toBe(false);
});

test("loading prop renders aria-busy only while loading", async () => {
  const el = make({}, "Go");
  el.loading = true;
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-busy")).toBe("true");
  expect(el.hasAttribute("loading")).toBe(true);
  el.loading = false;
  await el.updateComplete;
  expect(inner(el).hasAttribute("aria-busy")).toBe(false);
});

test("click delegation: natural bubbling preserves CustomEvent detail", () => {
  const el = make();
  let received: Event | null = null;
  el.addEventListener("click", (e) => (received = e));
  inner(el).dispatchEvent(new CustomEvent("click", { bubbles: true, detail: { n: 1 } }));
  expect(received, "host click listener fired").toBeTruthy();
  expect((received as unknown as CustomEvent).detail, "detail survives (no redispatch)").toEqual({
    n: 1,
  });
});

test("focus and blur of the inner button are redispatched on the host", async () => {
  const el = make({}, "Go");
  await el.updateComplete;
  const seen: string[] = [];
  el.addEventListener("focus", () => seen.push("focus"));
  el.addEventListener("blur", () => seen.push("blur"));
  inner(el).focus();
  inner(el).blur();
  expect(seen).toEqual(["focus", "blur"]);
});

test("missing accessible name warns once (dev)", () => {
  expect(warnings.filter((w) => w.includes("accessible name"))).toHaveLength(1);
});

test("component CSS is scoped with @scope and no style element is injected", () => {
  const el = make({}, "Go");
  expect(el.querySelector("style")).toBeNull();
  const scoped = allRules().filter(
    (rule) => rule instanceof CSSScopeRule && rule.start?.includes("fp-button"),
  );
  expect(scoped).not.toHaveLength(0);
  expect(scoped[0]!.cssText).toContain("[hydrated]");
});

test("icon and trailing render fp-icon around the text", async () => {
  const el = make({ icon: "copy", trailing: "caret-right" }, "Import");
  await el.updateComplete;
  const parts = Array.from(inner(el).children);
  expect(parts.map((part) => part.localName)).toEqual(["fp-icon", "span", "fp-icon"]);
  expect(parts[0]!.getAttribute("name")).toBe("copy");
  expect(parts[0]!.querySelector("svg"), "fp-icon rendered its glyph").toBeTruthy();
  expect(parts[1]!.textContent).toBe("Import");
  expect(parts[2]!.getAttribute("name")).toBe("caret-right");
});

test("loading: a moon spinner covers hidden content, keeps width, blocks activation", async () => {
  const el = make({}, "Deploy");
  await el.updateComplete;
  const btn = inner(el);
  const before = bg(btn);
  const width = btn.getBoundingClientRect().width;
  el.loading = true;
  await el.updateComplete;
  const canvas = btn.querySelector('canvas[data-fp-part="spinner"]');
  expect(canvas?.getAttribute("data-fp-motion")).toBe("blob-spinner");
  expect(canvas?.getAttribute("aria-hidden")).toBe("true");
  expect(btn.getBoundingClientRect().width).toBe(width);
  expect(getComputedStyle(btn.querySelector("span")!).visibility).toBe("hidden");
  expect(getComputedStyle(btn).cursor).toBe("progress");
  expect(bg(btn), "loading keeps variant polarity").toBe(before);
  let clicks = 0;
  el.addEventListener("click", () => clicks++);
  btn.click();
  expect(clicks, "click while loading is blocked").toBe(0);
  el.variant = "secondary";
  await el.updateComplete;
  expect(inner(el).querySelectorAll("canvas"), "one spinner after a re-render").toHaveLength(1);
  el.loading = false;
  await el.updateComplete;
  expect(inner(el).querySelector("canvas")).toBeNull();
  expect(getComputedStyle(inner(el).querySelector("span")!).visibility).toBe("visible");
});

test("loading: removing the host disposes the spinner and reconnecting mounts one again", async () => {
  const el = make({ loading: "" }, "Deploy");
  await el.updateComplete;
  expect(el.querySelectorAll("canvas")).toHaveLength(1);
  el.remove();
  expect(el.querySelectorAll("canvas")).toHaveLength(0);
  document.body.appendChild(el);
  await el.updateComplete;
  expect(el.querySelectorAll("canvas")).toHaveLength(1);
  el.remove();
});

test("forms: submit click submits with the inner button as submitter", async () => {
  const form = document.createElement("form");
  document.body.appendChild(form);
  const el = make({ type: "submit", name: "go", value: "1" }, "Save");
  form.appendChild(el);
  await el.updateComplete;
  expect(inner(el).form).toBe(form);
  let submitEvent: SubmitEvent | null = null;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submitEvent = e;
  });
  inner(el).click();
  expect(submitEvent, "submit fired").toBeTruthy();
  expect(submitEvent!.submitter, "native inner button is the submitter").toBe(inner(el));
  el.loading = true;
  await el.updateComplete;
  submitEvent = null;
  inner(el).click();
  expect(submitEvent, "loading blocks submission").toBeNull();
  form.remove();
});

test("forms: a reset button resets the surrounding form", async () => {
  const form = document.createElement("form");
  const field = document.createElement("input");
  field.defaultValue = "start";
  form.appendChild(field);
  document.body.appendChild(form);
  const el = make({ type: "reset" }, "Reset");
  form.appendChild(el);
  await el.updateComplete;
  field.value = "changed";
  inner(el).click();
  expect(field.value).toBe("start");
  form.remove();
});

test("forms: a disabled fieldset disables the native button", async () => {
  const fieldset = document.createElement("fieldset");
  document.body.appendChild(fieldset);
  const el = make({}, "Go");
  fieldset.appendChild(el);
  await el.updateComplete;
  fieldset.disabled = true;
  expect(inner(el).matches(":disabled")).toBe(true);
  let clicks = 0;
  el.addEventListener("click", () => clicks++);
  inner(el).click();
  expect(clicks).toBe(0);
  fieldset.disabled = false;
  expect(inner(el).matches(":disabled")).toBe(false);
  fieldset.remove();
});

test("a fieldset-disabled button looks disabled", async () => {
  const fieldset = document.createElement("fieldset");
  document.body.appendChild(fieldset);
  const el = make({}, "Go");
  fieldset.appendChild(el);
  await el.updateComplete;
  fieldset.disabled = true;
  await settles(() => bg(inner(el)), resolved("background-color", "var(--fp-button-disabled)"));
  expect(getComputedStyle(inner(el)).color).toBe(color("var(--fp-text-inactive)"));
  fieldset.remove();
});

test("keyboard: Tab focuses the inner button with a token focus halo; Enter and Space click", async () => {
  const wrap = document.createElement("div");
  const prev = document.createElement("button");
  prev.type = "button";
  prev.textContent = "prev";
  wrap.appendChild(prev);
  document.body.appendChild(wrap);
  const el = make({}, "Next");
  wrap.appendChild(el);
  await el.updateComplete;
  const btn = inner(el);
  await userEvent.click(page.elementLocator(prev));
  await userEvent.keyboard("[Tab]");
  expect(document.activeElement).toBe(btn);
  const halo = resolved("box-shadow", "var(--fp-halo-ink-focus)");
  await expect.poll(() => getComputedStyle(btn).boxShadow).toContain(halo);
  let clicks = 0;
  el.addEventListener("click", () => clicks++);
  await userEvent.keyboard("{Enter}");
  expect(clicks, "Enter activates").toBe(1);
  await userEvent.keyboard(" ");
  expect(clicks, "Space activates").toBe(2);
  wrap.remove();
});

test("primary is the Zen green pill with its on-accent text", async () => {
  const el = make({}, "Go");
  await el.updateComplete;
  expect(bg(inner(el))).toBe(color("var(--fp-accent-brand)"));
  expect(getComputedStyle(inner(el)).color).toBe(color("var(--fp-button-on-accent)"));
});

test("secondary is the ink pill with the curved top light and an ink hover", async () => {
  const el = make({ variant: "secondary" }, "Go");
  await el.updateComplete;
  expect(bg(inner(el))).toBe(color("var(--fp-ink)"));
  expect(getComputedStyle(inner(el)).boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)"));
  await userEvent.hover(page.elementLocator(inner(el)));
  await settles(() => bg(inner(el)), color("var(--fp-ink-hover)"));
});

test("destructive and outline bind their status and border tokens", async () => {
  const destructive = make({ variant: "destructive" }, "Delete");
  const outline = make({ variant: "outline" }, "Cancel");
  await destructive.updateComplete;
  await outline.updateComplete;
  expect(bg(inner(destructive))).toBe(color("var(--fp-status-error)"));
  expect(getComputedStyle(inner(outline)).borderTopColor).toBe(color("var(--fp-border-strong)"));
  expect(bg(inner(outline))).toBe("rgba(0, 0, 0, 0)");
});

test("nested is a squircle on ink-line", async () => {
  const el = make({ variant: "nested" }, "Open");
  await el.updateComplete;
  expect(bg(inner(el))).toBe(color("var(--fp-ink-line)"));
  expect(getComputedStyle(inner(el)).borderTopLeftRadius).toBe(
    resolved("border-top-left-radius", "var(--fp-radius-s)"),
  );
});

test("disabled fill is a muted tint with inactive text", async () => {
  const el = make({ variant: "secondary" }, "Go");
  await el.updateComplete;
  el.disabled = true;
  await el.updateComplete;
  await settles(() => bg(inner(el)), resolved("background-color", "var(--fp-button-disabled)"));
  expect(getComputedStyle(inner(el)).color).toBe(color("var(--fp-text-inactive)"));
});

test("href renders a link, and a disabled link cannot be followed", async () => {
  const el = make({ href: "#target" }, "Docs");
  await el.updateComplete;
  expect(el.querySelector("button")).toBeNull();
  const link = el.querySelector("a")!;
  expect(link.getAttribute("href")).toBe("#target");
  el.disabled = true;
  await el.updateComplete;
  const inert = el.querySelector("a")!;
  expect(inert.getAttribute("href")).toBeNull();
  expect(inert.getAttribute("aria-disabled")).toBe("true");
  let clicks = 0;
  el.addEventListener("click", () => clicks++);
  inert.click();
  expect(clicks).toBe(0);
});

test("aria-label and aria-labelledby reach the native control", async () => {
  const el = make({ "aria-label": "Stake ZNN" }, "Stake");
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-label")).toBe("Stake ZNN");
  el.setAttribute("aria-label", "Stake QSR");
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-label")).toBe("Stake QSR");
  el.removeAttribute("aria-label");
  el.setAttribute("aria-labelledby", "elsewhere");
  await el.updateComplete;
  expect(inner(el).hasAttribute("aria-label")).toBe(false);
  expect(inner(el).getAttribute("aria-labelledby")).toBe("elsewhere");
});

test("aria state on the host follows the native control", async () => {
  const el = make({ "aria-pressed": "false", "aria-expanded": "false", "aria-controls": "panel" });
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-pressed")).toBe("false");
  expect(inner(el).getAttribute("aria-expanded")).toBe("false");
  expect(inner(el).getAttribute("aria-controls")).toBe("panel");
  el.setAttribute("aria-pressed", "true");
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-pressed")).toBe("true");
  el.removeAttribute("aria-pressed");
  await el.updateComplete;
  expect(inner(el).hasAttribute("aria-pressed")).toBe(false);
});

test("the ghost variant renders its token recipe", async () => {
  const ghost = make({ variant: "ghost" }, "Ghost");
  await ghost.updateComplete;
  const ghostStyle = getComputedStyle(inner(ghost));
  expect(ghostStyle.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(ghostStyle.color).toBe(color("var(--fp-text-default)"));
});

test("sizes follow the control heights with a pill radius", async () => {
  const sizes = ["s", "m", "l", "xl"].map((size) => make({ size }, size));
  await Promise.all(sizes.map((el) => el.updateComplete));
  const heights = sizes.map((el) => inner(el).getBoundingClientRect().height);
  expect(heights[0]).toBe(32);
  expect(getComputedStyle(inner(sizes[1]!)).blockSize).toBe(
    resolved("block-size", "var(--fp-control-height-s)"),
  );
  expect(getComputedStyle(inner(sizes[2]!)).blockSize).toBe(
    resolved("block-size", "var(--fp-control-height-l)"),
  );
  expect(heights[3]).toBeGreaterThan(heights[2]!);
  expect(getComputedStyle(inner(sizes[1]!)).borderTopLeftRadius).toBe(
    resolved("border-top-left-radius", "var(--fp-radius-pill)"),
  );
  sizes[1]!.style.setProperty("--fp-button-radius", "3px");
  expect(getComputedStyle(inner(sizes[1]!)).borderTopLeftRadius).toBe("3px");
});

test("active-state recipes exist for every variant (CSSOM)", () => {
  const rules = allRules().filter((rule) => rule instanceof CSSStyleRule);
  expect(
    rules.some(
      (rule) =>
        rule.selectorText.includes("button") &&
        rule.selectorText.endsWith(":active") &&
        rule.style.getPropertyValue("background").includes("--_bg-active"),
    ),
  ).toBe(true);
  for (const variant of ["secondary", "ghost"]) {
    expect(
      rules.some(
        (rule) =>
          rule.selectorText.includes(`[variant="${variant}"]`) &&
          rule.style.getPropertyValue("--_bg-active") !== "",
      ),
      `${variant} :active fill`,
    ).toBe(true);
  }
});

test("icons keep their glyph when the button re-renders", async () => {
  const el = make({ icon: "plus", trailing: "caret-right" }, "Add");
  await el.updateComplete;
  el.disabled = true;
  await el.updateComplete;
  el.disabled = false;
  await el.updateComplete;
  await tick();
  const icons = [...inner(el).querySelectorAll("fp-icon")];
  expect(icons).toHaveLength(2);
  for (const icon of icons) expect(icon.querySelector("svg path")).not.toBeNull();
});

test("press shrinks enabled buttons and is turned off under reduced motion (CSSOM)", () => {
  const rules = allRules().filter((rule) => rule instanceof CSSStyleRule);
  const scales = rules
    .filter((rule) => rule.selectorText.includes("button") && rule.selectorText.includes(":active"))
    .map((rule) => [rule.selectorText, rule.style.getPropertyValue("scale")]);
  expect(
    scales.some(([selector, scale]) => scale === "0.96" && selector!.includes(":not(:disabled")),
  ).toBe(true);
  expect(scales.some(([, scale]) => scale === "none")).toBe(true);
});
