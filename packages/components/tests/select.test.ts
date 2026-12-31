import { expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { FpOption } from "../src/components/option.ts";
import { FpSelect } from "../src/components/select.ts";

FpOption.define();
FpSelect.define();

const POPOVER_SUPPORTED = typeof HTMLElement.prototype.showPopover === "function";

function press(el: Element, key: string, options: KeyboardEventInit = {}) {
  el.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      composed: true,
      cancelable: true,
      ...options,
    }),
  );
}

function makeSelect(
  options: Array<Record<string, string | boolean>> = [],
  attrs: Record<string, string | boolean> = {},
) {
  const el = document.createElement("fp-select") as FpSelect;
  for (const [name, value] of Object.entries(attrs)) {
    if (value === true) el.setAttribute(name, "");
    else if (value !== false) el.setAttribute(name, String(value));
  }
  for (const spec of options) {
    const opt = document.createElement("fp-option") as FpOption;
    for (const [name, value] of Object.entries(spec)) {
      if (value === true) opt.setAttribute(name, "");
      else if (value !== false) opt.setAttribute(name, String(value));
    }
    if (!("label" in spec)) opt.textContent = String(spec.value ?? "option");
    el.appendChild(opt);
  }
  document.body.appendChild(el);
  return el;
}

const FRUITS = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "durian", label: "Durian" },
];

function fruitSelect(attrs: Record<string, string | boolean> = {}) {
  const el = makeSelect(
    FRUITS.map((f) => ({ value: f.value, label: f.label })),
    { placeholder: "Pick fruit", ...attrs },
  );
  for (const [index, option] of Array.from(el.children).entries()) {
    (option as FpOption).textContent = FRUITS[index]!.label;
  }
  return el as FpSelect;
}

async function settled(el: FpSelect | FpOption) {
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

function field(el: FpSelect) {
  return el.shadowRoot!.querySelector<HTMLDivElement>("[data-fp-part='field']")!;
}

function panel(el: FpSelect) {
  return el.shadowRoot!.querySelector<HTMLDivElement>("[data-fp-part='panel']")!;
}

function options(el: FpSelect): FpOption[] {
  return Array.from(el.querySelectorAll("fp-option")) as FpOption[];
}

test("renders combobox field and listbox panel with ARIA wiring", async () => {
  const el = fruitSelect({ label: "Fruit" });
  await settled(el);
  const root = el.shadowRoot!;
  expect(root.mode).toBe("open");
  const fld = field(el);
  expect(fld.getAttribute("role")).toBe("combobox");
  expect(fld.getAttribute("aria-haspopup")).toBe("listbox");
  expect(fld.getAttribute("aria-expanded")).toBe("false");
  expect(fld.getAttribute("aria-controls")).toBe(panel(el).id);
  expect(panel(el).getAttribute("role")).toBe("listbox");
  expect(fld.getAttribute("aria-label")).toBe("Fruit");
});

test("initial selection from option selected attributes (single keeps first)", async () => {
  const el = makeSelect(
    [
      { value: "a", label: "Alpha", selected: true },
      { value: "b", label: "Beta", selected: true },
    ],
    { placeholder: "x" },
  );
  el.children[0]!.textContent = "Alpha";
  el.children[1]!.textContent = "Beta";
  await settled(el);
  expect(el.value).toBe("a");
  expect(el.getAttribute("value")).toBe("a");
  expect(options(el)[1]!.selected).toBe(false);
  expect(field(el).querySelector(".value")!.textContent).toBe("Alpha");
  expect(el.getAttribute("data-state")).toBe("filled");
});

test("value attribute drives selection and reflects back", async () => {
  const el = fruitSelect({ value: "banana" });
  await settled(el);
  expect(options(el)[1]!.getAttribute("aria-selected")).toBe("true");
  el.value = "cherry";
  await settled(el);
  expect(el.getAttribute("value")).toBe("cherry");
  expect(field(el).querySelector(".value")!.textContent).toBe("Cherry");
});

test("field states: data-state passthrough and custom :state() flags", async () => {
  const el = fruitSelect({ required: true });
  await settled(el);
  expect(el.getAttribute("data-state")).toBe("default");
  expect(el.matches(":state(filled)")).toBe(false);
  el.error = "Pick a fruit";
  await settled(el);
  expect(el.getAttribute("data-state")).toBe("error");
  expect(el.matches(":state(error)")).toBe(true);
  el.error = "";
  el.value = "apple";
  await settled(el);
  expect(el.getAttribute("data-state")).toBe("filled");
  expect(el.matches(":state(filled)")).toBe(true);
  el.disabled = true;
  await settled(el);
  expect(el.matches(":state(disabled)")).toBe(true);
});

test("disabled select renders inert field and blocks opening", async () => {
  const el = fruitSelect({ disabled: true });
  await settled(el);
  expect(field(el).getAttribute("aria-disabled")).toBe("true");
  field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  await settled(el);
  expect(el.open).toBe(false);
});

test("panel title slot toggles and divider/title option roles", async () => {
  const el = fruitSelect();
  const title = document.createElement("span");
  title.slot = "title";
  title.textContent = "Fruits";
  el.prepend(title);
  const divider = document.createElement("fp-option");
  divider.setAttribute("type", "divider");
  const label = document.createElement("fp-option");
  label.setAttribute("type", "title");
  label.textContent = "Berries";
  el.append(divider, label);
  await settled(el);
  const titleBox = el.shadowRoot!.querySelector("[data-fp-part='panel-title']") as HTMLElement;
  expect(titleBox.hasAttribute("hidden")).toBe(false);
  expect(divider.getAttribute("role")).toBe("separator");
  expect(label.getAttribute("role")).toBe("presentation");
  title.remove();
  await settled(el);
  expect(titleBox.hasAttribute("hidden")).toBe(true);
});

test("click opens panel via Popover API, aria-expanded syncs, events fire", async () => {
  const el = fruitSelect();
  await settled(el);
  const events: string[] = [];
  el.addEventListener("open", () => events.push("open"));
  el.addEventListener("close", () => events.push("close"));
  field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  await settled(el);
  expect(el.open).toBe(true);
  expect(el.getAttribute("open")).toBe("");
  expect(field(el).getAttribute("aria-expanded")).toBe("true");
  expect(el.getAttribute("data-state")).toBe("open");
  if (POPOVER_SUPPORTED) {
    expect(panel(el).parentElement!.matches(":popover-open")).toBe(true);
  } else {
    expect(panel(el).parentElement!.hasAttribute("data-open")).toBe(true);
  }
  field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  await settled(el);
  expect(el.open).toBe(false);
  expect(events).toEqual(["open", "close"]);
});

test("keyboard: ArrowDown opens focusing selected else first; ArrowUp opens at last", async () => {
  const el = fruitSelect({ value: "banana" });
  await settled(el);
  press(field(el), "ArrowDown");
  await settled(el);
  expect(el.open).toBe(true);
  await expect.poll(() => options(el)[1].matches(":focus")).toBe(true);
  press(options(el)[1]!, "Escape");
  await settled(el);
  expect(el.open).toBe(false);
  expect(field(el).matches(":focus")).toBe(true);
  press(field(el), "ArrowUp");
  await settled(el);
  await expect.poll(() => options(el)[3].matches(":focus")).toBe(true);
});

test("keyboard: navigation does not wrap, Home/End/PageDown move", async () => {
  const el = fruitSelect();
  await settled(el);
  press(field(el), "ArrowDown");
  await settled(el);
  const opts = options(el);
  await expect.poll(() => opts[0].matches(":focus")).toBe(true);
  press(opts[0]!, "ArrowUp");
  await expect.poll(() => opts[0].matches(":focus")).toBe(true);
  press(opts[0]!, "ArrowDown");
  await expect.poll(() => opts[1].matches(":focus")).toBe(true);
  press(opts[1]!, "End");
  await expect.poll(() => opts[3].matches(":focus")).toBe(true);
  press(opts[3]!, "ArrowDown");
  await expect.poll(() => opts[3].matches(":focus")).toBe(true);
  press(opts[3]!, "Home");
  await expect.poll(() => opts[0].matches(":focus")).toBe(true);
  press(opts[0]!, "PageDown");
  await expect.poll(() => opts[Math.min(0 + 10, 3)]!.matches(":focus")).toBe(true);
});

test("keyboard: Enter selects and closes with focus restored; Escape discards", async () => {
  const el = fruitSelect();
  await settled(el);
  press(field(el), "ArrowDown");
  await settled(el);
  const changes: unknown[] = [];
  el.addEventListener("change", (e) => changes.push((e as CustomEvent).detail));
  press(options(el)[2]!, "ArrowDown");
  press(options(el)[2]!, "Enter");
  await settled(el);
  expect(el.value).toBe("cherry");
  expect(el.open).toBe(false);
  expect(field(el).matches(":focus")).toBe(true);
  expect(changes).toEqual([{ value: "cherry", values: ["cherry"], multiple: false }]);
  press(field(el), "Enter");
  await settled(el);
  expect(el.open).toBe(true);
  press(options(el)[0]!, "Escape");
  await settled(el);
  expect(el.value).toBe("cherry");
  expect(el.open).toBe(false);
});

test("keyboard: Tab in listbox selects and closes (single select)", async () => {
  const el = fruitSelect();
  await settled(el);
  press(field(el), "ArrowDown");
  await settled(el);
  press(options(el)[3]!, "Tab");
  await settled(el);
  expect(el.value).toBe("durian");
  expect(el.open).toBe(false);
});

test("keyboard: Alt+ArrowUp selects and closes", async () => {
  const el = fruitSelect();
  await settled(el);
  press(field(el), "ArrowDown");
  await settled(el);
  press(options(el)[1]!, "ArrowUp", { altKey: true });
  await settled(el);
  expect(el.value).toBe("banana");
  expect(el.open).toBe(false);
});

test("typeahead: prefix match, repeated-char cycling, 1s reset", async () => {
  vi.useFakeTimers();
  const flush = async (el: FpSelect) => {
    await el.updateComplete;
    await vi.advanceTimersByTimeAsync(0);
  };
  try {
    const el = fruitSelect();
    await flush(el);
    press(field(el), "c");
    await flush(el);
    expect(el.open).toBe(true);
    await vi.advanceTimersByTimeAsync(600);
    await expect.poll(() => options(el)[2].matches(":focus")).toBe(true);
    press(options(el)[1]!, "ArrowDown");
    press(options(el)[2]!, "c");
    await flush(el);
    await expect.poll(() => options(el)[2].matches(":focus")).toBe(true);
    vi.advanceTimersByTime(1100);
    press(options(el)[2]!, "c");
    await flush(el);
    await expect.poll(() => options(el)[2].matches(":focus")).toBe(true);
    vi.advanceTimersByTime(1100);
    press(options(el)[2]!, "a");
    await flush(el);
    await expect.poll(() => options(el)[0].matches(":focus")).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test("multi-select: chips render, Space toggles keeping panel open, chip remove fires change", async () => {
  const el = fruitSelect({ multiple: true });
  await settled(el);
  const changes: unknown[] = [];
  el.addEventListener("change", (e) => changes.push((e as CustomEvent).detail));
  press(field(el), "ArrowDown");
  await settled(el);
  expect(panel(el).getAttribute("aria-multiselectable")).toBe("true");
  press(options(el)[0]!, " ");
  await settled(el);
  expect(el.open).toBe(true);
  expect(el.value).toBe("apple");
  const chips = field(el).querySelectorAll(".chip");
  expect(chips.length).toBe(1);
  expect(chips[0]!.querySelector(".chip-label")!.textContent).toBe("Apple");
  const remove = chips[0]!.querySelector<HTMLButtonElement>(".chip-remove")!;
  expect(remove.getAttribute("aria-label")).toBe("Remove Apple");
  remove.click();
  await settled(el);
  expect(el.value).toBe("");
  expect(field(el).querySelectorAll(".chip").length).toBe(0);
  expect(changes).toEqual([
    { value: "apple", values: ["apple"], multiple: true },
    { value: "", values: [], multiple: true },
  ]);
});

test("multi-select: Backspace on field removes last chip", async () => {
  const el = fruitSelect({ multiple: true, value: "apple,banana" });
  await settled(el);
  press(field(el), "Backspace");
  await settled(el);
  expect(el.value).toBe("apple");
});

test("form integration: name/value submit, required validation, reset, restore", async () => {
  const form = document.createElement("form");
  document.body.appendChild(form);
  const el = document.createElement("fp-select") as FpSelect;
  el.setAttribute("name", "fruit");
  el.setAttribute("required", "");
  el.setAttribute("placeholder", "pick");
  for (const fruit of FRUITS.slice(0, 2)) {
    const opt = document.createElement("fp-option") as FpOption;
    opt.value = fruit.value;
    opt.textContent = fruit.label;
    el.appendChild(opt);
  }
  form.appendChild(el);
  await settled(el);
  expect(el.checkValidity()).toBe(false);
  el.value = "banana";
  await settled(el);
  expect(el.checkValidity()).toBe(true);
  const data = new FormData(form);
  expect(data.get("fruit")).toBe("banana");
  form.reset();
  await settled(el);
  expect(el.value).toBe("");
  el.formStateRestoreCallback("apple");
  await settled(el);
  expect(el.value).toBe("apple");
});

test("form integration: multiple submits repeated entries", async () => {
  const form = document.createElement("form");
  document.body.appendChild(form);
  const el = document.createElement("fp-select") as FpSelect;
  el.setAttribute("name", "fruits");
  el.setAttribute("multiple", "");
  for (const fruit of FRUITS.slice(0, 3)) {
    const opt = document.createElement("fp-option") as FpOption;
    opt.value = fruit.value;
    opt.textContent = fruit.label;
    el.appendChild(opt);
  }
  form.appendChild(el);
  await settled(el);
  el.value = "apple,cherry";
  await settled(el);
  const data = new FormData(form);
  expect(data.getAll("fruits")).toEqual(["apple", "cherry"]);
});

test("popover panel positions under field (bottom-start) and flips near viewport bottom", async () => {
  const el = fruitSelect();
  await settled(el);
  field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  await settled(el);
  const fieldRect = field(el).getBoundingClientRect();
  await expect
    .poll(() => panel(el).getBoundingClientRect().top)
    .toBeGreaterThanOrEqual(fieldRect.bottom - 1);
  const panelRect = panel(el).getBoundingClientRect();
  expect(Math.abs(panelRect.left - fieldRect.left)).toBeLessThanOrEqual(1);
  press(field(el), "Escape");
  await settled(el);

  const spacer = document.createElement("div");
  spacer.style.height = "95vh";
  el.before(spacer);
  el.scrollIntoView({ block: "end", behavior: "instant" });
  await settled(el);
  field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  await settled(el);
  const flipped = panel(el).dataset.placement ?? "";
  expect(flipped.startsWith("top")).toBe(true);
  await expect
    .poll(() => panel(el).getBoundingClientRect().bottom)
    .toBeLessThanOrEqual(field(el).getBoundingClientRect().top + 1);
  spacer.remove();
  window.scrollTo(0, 0);
});

test("fallback path: without Popover API, data-open shows panel and document pointerdown closes", async () => {
  const original = HTMLElement.prototype.showPopover;
  const originalHide = HTMLElement.prototype.hidePopover;
  delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
  delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
  try {
    const el = fruitSelect();
    await settled(el);
    field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    await settled(el);
    expect(el.open).toBe(true);
    expect(panel(el).parentElement!.hasAttribute("data-open")).toBe(true);
    expect(getComputedStyle(panel(el)).display).not.toBe("none");
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await settled(el);
    expect(el.open).toBe(false);
    expect(panel(el).parentElement!.hasAttribute("data-open")).toBe(false);
  } finally {
    (HTMLElement.prototype as { showPopover?: unknown }).showPopover = original;
    (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover = originalHide;
  }
});

test("outside click closes via popover light dismiss", async () => {
  const el = fruitSelect();
  await settled(el);
  field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  await settled(el);
  expect(el.open).toBe(true);
  await userEvent.click(document.body);
  await settled(el);
  expect(el.open).toBe(false);
});

test("trusted Escape on open popover triggers native close request and syncs state", async () => {
  if (!POPOVER_SUPPORTED) return;
  const el = fruitSelect();
  await settled(el);
  field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  await settled(el);
  expect(el.open).toBe(true);
  await userEvent.keyboard("{Escape}");
  await settled(el);
  expect(el.open).toBe(false);
});

test("fallback path: Escape on document closes", async () => {
  const original = HTMLElement.prototype.showPopover;
  delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
  try {
    const el = fruitSelect();
    await settled(el);
    field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    await settled(el);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settled(el);
    expect(el.open).toBe(false);
  } finally {
    (HTMLElement.prototype as { showPopover?: unknown }).showPopover = original;
  }
});

test("token-bound styling: every color literal sits inside a var() fallback", async () => {
  const el = fruitSelect();
  await settled(el);
  const css = el.shadowRoot!.querySelector("style")!.textContent ?? "";
  const stripped = css.replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, "var()");
  expect(stripped.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toHaveLength(0);
  expect(stripped.match(/rgba?\(/g) ?? []).toHaveLength(0);
  const props = css.match(/var\(--fp-[a-z0-9-]+/g) ?? [];
  expect(props.length).toBeGreaterThan(30);
});

test("option element: value/label/type/disabled/selected semantics", async () => {
  const el = fruitSelect();
  await settled(el);
  const opts = options(el);
  expect(opts[0]!.label).toBe("Apple");
  expect(opts[0]!.getAttribute("role")).toBe("option");
  expect(opts[0]!.tabIndex).toBe(-1);
  opts[0]!.disabled = true;
  await settled(opts[0]!);
  expect(opts[0]!.getAttribute("aria-disabled")).toBe("true");
});

test.skipIf(!POPOVER_SUPPORTED)("a panel flipped above the trigger keeps its height", async () => {
  const el = fruitSelect();
  el.style.cssText = "position:fixed;left:8px;bottom:8px";
  await settled(el);
  el.open = true;
  await settled(el);
  await expect
    .poll(() => panel(el).getBoundingClientRect().bottom)
    .toBeLessThanOrEqual(field(el).getBoundingClientRect().top);
  const list = el.shadowRoot!.querySelector<HTMLDivElement>(".panel-items")!;
  expect(list.scrollHeight).toBeLessThanOrEqual(list.clientHeight);
});
