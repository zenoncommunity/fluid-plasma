import { afterEach, expect, test } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import { tick } from "./styles.ts";

import { FpCheckbox } from "../src/components/checkbox.ts";
import { FpRadio, FpRadioGroup } from "../src/components/radio.ts";
import { FpSwitch } from "../src/components/switch.ts";

FpCheckbox.define();
FpRadio.define();
FpRadioGroup.define();
FpSwitch.define();

afterEach(() => {
  document.body.replaceChildren();
});

function make<T extends HTMLElement>(
  tag: string,
  attrs: Record<string, string> = {},
  text = "",
): T {
  const el = document.createElement(tag) as T;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  if (text) el.textContent = text;
  return el;
}

function inForm(...children: HTMLElement[]): HTMLFormElement {
  const form = document.createElement("form");
  form.append(...children);
  document.body.append(form);
  return form;
}

async function radios(
  group: string,
  body: string,
  inside = "form",
): Promise<{ group: FpRadioGroup; items: FpRadio[] }> {
  const wrap = document.createElement(inside);
  document.body.append(wrap);
  wrap.innerHTML = `<fp-radio-group ${group}>${body}</fp-radio-group>`;
  await tick();
  const el = wrap.querySelector("fp-radio-group") as FpRadioGroup;
  return { group: el, items: Array.from(el.querySelectorAll<FpRadio>("fp-radio")) };
}

async function axRadioGroupNames(): Promise<string[]> {
  type Frame = { frame: { id: string }; childFrames?: Frame[] };
  type Node = { role?: { value: string }; name?: { value: string } };
  const session = cdp() as unknown as {
    send(method: string, params?: object): Promise<{ frameTree: Frame; nodes: Node[] }>;
  };
  const ids: string[] = [];
  const walk = (frame: Frame): void => {
    ids.push(frame.frame.id);
    frame.childFrames?.forEach(walk);
  };
  walk((await session.send("Page.getFrameTree")).frameTree);
  const names: string[] = [];
  for (const frameId of ids) {
    const { nodes } = await session.send("Accessibility.getFullAXTree", { frameId });
    for (const node of nodes) {
      if (node.role?.value === "radiogroup") names.push(node.name?.value ?? "");
    }
  }
  return names;
}

test("checkbox labels its native input and clears indeterminate on toggle", async () => {
  const checkbox = make<FpCheckbox>("fp-checkbox", {}, "Terms");
  document.body.append(checkbox);
  const input = checkbox.querySelector("input")!;
  expect(input.type).toBe("checkbox");
  expect(input.labels![0]!.textContent?.trim()).toBe("Terms");

  checkbox.indeterminate = true;
  await checkbox.updateComplete;
  expect(checkbox.querySelector("input")!.indeterminate).toBe(true);

  checkbox.querySelector("input")!.click();
  await checkbox.updateComplete;
  expect(checkbox.checked).toBe(true);
  expect(checkbox.indeterminate).toBe(false);
  expect(checkbox.querySelector("input")!.indeterminate).toBe(false);
});

test("checkbox supports Space, required validity, form data and disabling", async () => {
  const checkbox = make<FpCheckbox>(
    "fp-checkbox",
    { name: "terms", required: "", value: "accepted" },
    "Terms",
  );
  const form = inForm(checkbox);

  expect(checkbox.checkValidity()).toBe(false);
  checkbox.querySelector("input")!.focus();
  await userEvent.keyboard(" ");
  await checkbox.updateComplete;
  expect(checkbox.checkValidity()).toBe(true);
  expect(new FormData(form).get("terms")).toBe("accepted");

  checkbox.disabled = true;
  await checkbox.updateComplete;
  expect(checkbox.querySelector("input")!.willValidate).toBe(false);
  expect(new FormData(form).has("terms")).toBe(false);
});

test("form reset unchecks a checkbox the user checked", async () => {
  const checkbox = make<FpCheckbox>("fp-checkbox", { name: "terms" }, "Terms");
  const form = inForm(checkbox);
  checkbox.querySelector("input")!.click();
  await checkbox.updateComplete;
  form.reset();
  await tick();
  expect([checkbox.querySelector("input")!.checked, checkbox.checked]).toEqual([false, false]);
});

test("switch has switch semantics, keyboard toggling and form participation", async () => {
  const control = make<FpSwitch>(
    "fp-switch",
    { name: "notifications", value: "enabled" },
    "Notifications",
  );
  const form = inForm(control);
  const input = control.querySelector("input")!;

  expect(control.shadowRoot).toBeNull();
  expect(input.getAttribute("role")).toBe("switch");
  expect(input.labels![0]!.textContent?.trim()).toBe("Notifications");
  input.focus();
  await userEvent.keyboard(" ");
  await control.updateComplete;
  expect(control.checked).toBe(true);
  expect(new FormData(form).get("notifications")).toBe("enabled");
});

test("radio group is a named radiogroup, keeps one selection and submits its value", async () => {
  const { items } = await radios(
    `label="Delivery speed" name="delivery"`,
    `<fp-radio value="standard">Standard</fp-radio><fp-radio value="express">Express</fp-radio>`,
  );
  const form = document.querySelector("form")!;
  const [standard, express] = items as [FpRadio, FpRadio];

  expect(await axRadioGroupNames()).toContain("Delivery speed");
  expect(items.map((radio) => radio.querySelector("input")!.name)).toEqual([
    "delivery",
    "delivery",
  ]);
  standard.querySelector("input")!.click();
  express.querySelector("input")!.click();
  await tick();
  expect([standard.checked, express.checked]).toEqual([false, true]);
  expect(new FormData(form).get("delivery")).toBe("express");

  express.disabled = true;
  await express.updateComplete;
  expect(new FormData(form).has("delivery")).toBe(false);
});

test("radio arrow keys wrap, skip disabled radios and move focus", async () => {
  const { items } = await radios(
    `label="Plan" name="plan"`,
    `<fp-radio value="a" checked>First</fp-radio><fp-radio value="b" disabled>Skipped</fp-radio><fp-radio value="c">Last</fp-radio>`,
    "div",
  );
  const [first, , last] = items as [FpRadio, FpRadio, FpRadio];

  first.querySelector("input")!.focus();
  await userEvent.keyboard("{ArrowLeft}");
  await tick();
  expect([first.checked, last.checked]).toEqual([false, true]);
  expect(last.querySelector("input")).toBe(document.activeElement);
});

test("required radios are invalid until one of the group is selected", async () => {
  const { items } = await radios(
    `label="Required choice" name="choice"`,
    `<fp-radio value="one" required>One</fp-radio><fp-radio value="two">Two</fp-radio>`,
  );
  const form = document.querySelector("form")!;
  expect(form.checkValidity()).toBe(false);

  items[1]!.querySelector("input")!.click();
  await tick();
  expect(form.checkValidity()).toBe(true);
});

test("form reset restores the initial radio selection", async () => {
  const { items } = await radios(
    `label="Plan" name="reset-plan"`,
    `<fp-radio value="first" checked>First</fp-radio><fp-radio value="second">Second</fp-radio>`,
  );
  const form = document.querySelector("form")!;
  items[1]!.querySelector("input")!.click();
  await tick();
  form.reset();
  await tick();
  expect(new FormData(form).get("reset-plan")).toBe("first");
});

test("radio group names radios that are built by script", async () => {
  const group = make<FpRadioGroup>("fp-radio-group", { label: "Script", name: "script" });
  group.append(make("fp-radio", { value: "a" }, "A"), make("fp-radio", { value: "b" }, "B"));
  inForm(group);
  await tick();
  expect(Array.from(group.querySelectorAll("input"), (input) => input.name)).toEqual([
    "script",
    "script",
  ]);
});

test("a saving switch holds its state and keeps a small spinner inside the thumb", async () => {
  const el = make<FpSwitch>("fp-switch", { saving: "" }, "Sync");
  document.body.append(el);
  for (const [size, pixels] of [
    ["m", "12px"],
    ["s", "8px"],
  ] as const) {
    el.size = size;
    await tick();
    const canvas = el.querySelector<HTMLCanvasElement>(".thumb > canvas")!;
    expect([canvas.style.width, canvas.style.height], size).toEqual([pixels, pixels]);
  }
  await userEvent.click(el.input!);
  expect([el.checked, el.input!.checked]).toEqual([false, false]);
  expect(el.input!.getAttribute("aria-busy")).toBe("true");
  el.saving = false;
  await tick();
  expect(el.querySelector("canvas")).toBeNull();
  await userEvent.click(el.input!);
  expect(el.checked).toBe(true);
});

test("radios in a group with nothing checked stay empty", async () => {
  const group = make("fp-radio-group", { name: "speed", label: "Speed" });
  group.append(make("fp-radio", { value: "a" }, "A"), make("fp-radio", { value: "b" }, "B"));
  document.body.append(group);
  await tick();
  for (const input of group.querySelectorAll("input")) {
    expect(input.matches(":indeterminate")).toBe(true);
    expect(getComputedStyle(input).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  }
});
