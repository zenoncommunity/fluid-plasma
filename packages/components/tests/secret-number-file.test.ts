import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpFileInput } from "../src/components/file-input.ts";
import { FpNumberInput } from "../src/components/number-input.ts";
import { FpSensitiveInput } from "../src/components/sensitive-input.ts";

FpSensitiveInput.define();
FpNumberInput.define();
FpFileInput.define();

const formOf = async <T extends Element>(markup: string): Promise<[T, HTMLFormElement]> => {
  const form = await mount<HTMLFormElement>(`<form>${markup}</form>`);
  return [form.firstElementChild as T, form];
};
const file = (name: string, size = 10): File => new File([new Uint8Array(size)], name);
const drag = (node: Element, type: string, files: File[] = []): void => {
  const data = new DataTransfer();
  for (const item of files) data.items.add(item);
  node.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
};

beforeEach(still);
afterEach(async () => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  await moving();
});

test("sensitive input masks, reveals, submits and resets", async () => {
  const [el, form] = await formOf<FpSensitiveInput>(
    `<fp-sensitive-input name="phrase" label="Phrase" value="orbit"></fp-sensitive-input>`,
  );
  const input = el.querySelector("input")!;
  const reveal = el.querySelector<HTMLButtonElement>('[data-action="reveal"]')!;
  expect(input.type).toBe("password");
  expect(reveal.getAttribute("aria-label")).toBe("Show Phrase");
  await userEvent.click(reveal);
  await tick();
  expect(el.querySelector("input")).toBe(input);
  expect(input.type).toBe("text");
  expect(reveal.getAttribute("aria-pressed")).toBe("true");
  await userEvent.fill(input, "cactus");
  expect(new FormData(form).get("phrase")).toBe("cactus");
  form.reset();
  await until(() => input.value === "orbit");
  expect(el.querySelector('[data-action="copy"]')).toBeNull();
});

test("sensitive input copies on request and reports failure", async () => {
  const [el] = await formOf<FpSensitiveInput>(
    `<fp-sensitive-input label="Phrase" value="orbit" copyable></fp-sensitive-input>`,
  );
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  const copies = vi.fn();
  el.addEventListener("copy", copies);
  el.querySelector<HTMLButtonElement>('[data-action="copy"]')!.click();
  await until(() => el.querySelector(".copied")!.textContent === "Copied");
  expect(write).toHaveBeenCalledWith("orbit");
  expect(copies).toHaveBeenCalledTimes(1);
  write.mockRejectedValue(new Error("denied"));
  await el.copyValue();
  await tick();
  expect(el.querySelector(".copied")!.textContent).toBe("Copy failed");
});

test("number input steps with keys and buttons inside its range", async () => {
  const [el, form] = await formOf<FpNumberInput>(
    `<fp-number-input name="amount" label="Amount" value="5" min="0" max="12"></fp-number-input>`,
  );
  const input = el.querySelector("input")!;
  const [less, more] = [...el.querySelectorAll<HTMLButtonElement>(".stepper")];
  expect(more!.getAttribute("aria-label")).toBe("Increase Amount");
  input.focus();
  await userEvent.keyboard("[ArrowUp]");
  expect(el.value).toBe("6");
  await userEvent.keyboard("[PageUp]");
  expect(el.value).toBe("12");
  expect(more!.disabled).toBe(true);
  await userEvent.keyboard("[PageDown]");
  expect(el.value).toBe("2");
  less!.focus();
  await userEvent.keyboard("[Enter]");
  expect(el.value).toBe("1");
  expect(new FormData(form).get("amount")).toBe("1");
});

test("number input repeats while held, stops on release and flags overflow", async () => {
  const [el] = await formOf<FpNumberInput>(
    `<fp-number-input label="Amount" value="0" step="0.5"></fp-number-input>`,
  );
  const more = el.querySelectorAll<HTMLButtonElement>(".stepper")[1]!;
  more.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
  expect(el.value).toBe("0.5");
  await until(() => Number(el.value) >= 2);
  more.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  const held = el.value;
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(el.value).toBe(held);
  el.max = "1";
  await tick();
  expect(el.hasAttribute("data-out-of-range")).toBe(true);
  expect(el.querySelector("input")!.getAttribute("aria-invalid")).toBe("true");
});

test("number input hides steppers when read only", async () => {
  const [el] = await formOf<FpNumberInput>(
    `<fp-number-input label="Amount" value="3" readonly></fp-number-input>`,
  );
  expect(getComputedStyle(el.querySelector(".steppers")!).display).toBe("none");
  expect(el.stepBy(1)).toBe(false);
});

test("file input takes, validates and removes files in a form", async () => {
  const [el, form] = await formOf<FpFileInput>(
    `<fp-file-input name="keystore" label="Keystore" accept=".dat" limit="1024" required></fp-file-input>`,
  );
  const changes = vi.fn();
  el.addEventListener("change", changes);
  expect(form.checkValidity()).toBe(false);
  el.take([file("notes.txt")]);
  expect(el.dataset.state).toBe("error");
  expect(el.textContent).toContain("Not an accepted file");
  el.take([file("big.dat", 4096)]);
  expect(el.textContent).toContain("Larger than 1 KB");
  el.take([file("wallet.dat")]);
  expect(el.dataset.state).toBe("filled");
  expect((new FormData(form).get("keystore") as File).name).toBe("wallet.dat");
  expect(form.checkValidity()).toBe(true);
  el.querySelector<HTMLButtonElement>('[data-fp-part="clear"]')!.click();
  expect(el.files).toEqual([]);
  expect(document.activeElement).toBe(el.querySelector('[data-fp-part="browse"]'));
  expect(changes).toHaveBeenCalledTimes(4);
});

test("file input gathers a drop, takes dropped files and resets", async () => {
  await moving();
  const [el, form] = await formOf<FpFileInput>(
    `<fp-file-input name="f" label="Files" mode="dropzone" multiple></fp-file-input>`,
  );
  const box = el.querySelector('[data-fp-part="box"]')!;
  drag(box, "dragenter", [file("a.dat")]);
  expect(el.dataset.state).toBe("over");
  expect(el.querySelector<HTMLElement>('[data-fp-part="blob"]')!.style.opacity).toBe("1");
  drag(box, "drop", [file("a.dat"), file("b.dat")]);
  expect(el.files.map((f) => f.name)).toEqual(["a.dat", "b.dat"]);
  expect(el.querySelectorAll('[data-fp-part="list"] li')).toHaveLength(2);
  form.reset();
  expect(el.files).toEqual([]);
  expect(el.dataset.state).toBe("empty");
});

test("file input shows a moon spinner while loading and ignores input when disabled", async () => {
  const [el] = await formOf<FpFileInput>(
    `<fp-file-input label="Keystore" loading></fp-file-input>`,
  );
  expect(el.querySelector("fp-spinner")!.getAttribute("variant")).toBe("moon");
  expect(el.getAttribute("aria-busy")).toBe("true");
  el.loading = false;
  el.disabled = true;
  await tick();
  expect(el.querySelector("fp-spinner")).toBeNull();
  el.take([file("a.dat")]);
  expect(el.files).toEqual([]);
});

test("file input reports one change for a browsed file", async () => {
  const [el] = await formOf<FpFileInput>(`<fp-file-input label="Keystore"></fp-file-input>`);
  const changes: unknown[] = [];
  el.addEventListener("change", (event) => changes.push((event as CustomEvent).detail));
  const picker = el.querySelector<HTMLInputElement>('[data-fp-part="picker"]')!;
  await userEvent.upload(picker, file("wallet.dat"));
  await until(() => el.files.length === 1);
  expect(changes).toHaveLength(1);
  expect(changes[0]).toBeTruthy();
});
