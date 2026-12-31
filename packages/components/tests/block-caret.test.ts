import { expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "../src/components/input.ts";
import "../src/components/textarea.ts";
import { tick } from "./styles.ts";

const caret = () => document.querySelector<HTMLElement>("[data-fp-block-caret]");

test.each(["fp-input", "fp-textarea"])("%s draws its block cursor over the letter", async (tag) => {
  document.body.innerHTML = `<${tag} aria-label="Memo"></${tag}>`;
  await tick();
  const control = document.querySelector<HTMLInputElement>(`${tag} :is(input, textarea)`)!;
  await userEvent.type(control, "Rent");
  control.setSelectionRange(1, 1);
  await expect.poll(() => caret()?.textContent).toBe("e");
  expect(control.style.caretColor).toBe("transparent");
  const box = caret()!.getBoundingClientRect();
  const own = control.getBoundingClientRect();
  expect(box.left).toBeGreaterThan(own.left);
  expect(box.top + box.height / 2).toBeGreaterThan(own.top);
  expect(box.top + box.height / 2).toBeLessThan(own.bottom);

  control.setSelectionRange(0, 3);
  await expect.poll(() => caret()).toBeNull();
  control.blur();
  expect(control.style.caretColor).toBe("");
});

test("the drawn cursor follows a word onto the next line", async () => {
  document.body.innerHTML = `<fp-textarea aria-label="Memo" style="width: 220px"></fp-textarea>`;
  await tick();
  const control = document.querySelector("textarea")!;
  await userEvent.type(control, "one two three four five sixteenseventeen");
  const at = control.value.indexOf("sixteen");
  control.setSelectionRange(0, 0);
  await expect.poll(() => caret()?.textContent).toBe("o");
  const first = caret()!.getBoundingClientRect();
  control.setSelectionRange(at, at);
  await expect.poll(() => caret()?.textContent).toBe("s");
  const wrapped = caret()!.getBoundingClientRect();
  expect(wrapped.top).toBeGreaterThan(first.top);
  expect(Math.abs(wrapped.left - first.left)).toBeLessThan(2);
  control.blur();
});

test("the drawn cursor keeps an author's colour, emoji and the end of a long value", async () => {
  document.body.innerHTML = `<fp-input aria-label="Memo" style="width: 180px"></fp-input>`;
  await tick();
  const control = document.querySelector("input")!;
  control.style.caretColor = "red";
  control.value = "😀a";
  control.focus();
  control.setSelectionRange(0, 0);
  await expect.poll(() => caret()?.textContent).toBe("😀");
  control.value = "a long value that runs well past the edge of this narrow field";
  control.setSelectionRange(control.value.length, control.value.length);
  control.scrollLeft = control.scrollWidth;
  await expect.poll(() => caret()?.textContent).toBe(" ");
  const before = caret()!.getBoundingClientRect().top;
  control
    .closest("fp-input")!
    .insertAdjacentHTML("beforebegin", `<div style="height: 80px"></div>`);
  await expect.poll(() => caret()!.getBoundingClientRect().top).toBeGreaterThan(before + 70);
  control.blur();
  expect(control.style.caretColor).toBe("red");
});

test("removing a focused field stops the drawn cursor's frames", async () => {
  const swallow = (event: Event): void => event.stopImmediatePropagation();
  window.addEventListener("blur", swallow, true);
  try {
    document.body.innerHTML = `<fp-input aria-label="Memo"></fp-input>`;
    await tick();
    const control = document.querySelector("input")!;
    await userEvent.type(control, "Rent");
    await expect.poll(() => caret()?.textContent).toBe(" ");
    control.closest("fp-input")!.remove();
    await expect.poll(() => caret()).toBeNull();
    const frames = vi.spyOn(window, "requestAnimationFrame");
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(frames).not.toHaveBeenCalled();
    frames.mockRestore();
    expect(control.style.caretColor).toBe("");
  } finally {
    window.removeEventListener("blur", swallow, true);
  }
});
