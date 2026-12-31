import { afterEach, expect, test } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { FpButton } from "../src/components/button.ts";
import { FpInputGroup } from "../src/components/input-group.ts";
import "../src/styles/plasma.css";
import { tick } from "./styles.ts";

FpButton.define();
FpInputGroup.define();

afterEach(async () => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-fp-speed");
  await reducedMotion("no-preference");
});

async function reducedMotion(value: "reduce" | "no-preference"): Promise<void> {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });
}

const POLL = { timeout: 6000 };

async function mount(
  attrs = 'appearance="coalesced"',
  action = '<button type="button">Send</button>',
  value = "z1qzal",
) {
  document.body.innerHTML = `<div style="width: 24rem"><fp-input-group ${attrs}><input aria-label="Recipient" value="${value}" />${action}</fp-input-group></div>`;
  await tick();
  const group = document.querySelector("fp-input-group") as FpInputGroup;
  const input = group.querySelector("input")!;
  const button = group.querySelector<HTMLButtonElement>("button")!;
  const sent: string[] = [];
  group.addEventListener("send", (event) => sent.push((event as CustomEvent).detail.value));
  const status = () => group.querySelector(":scope > .status")!.textContent;
  const sizes = () => {
    const origin = group.getBoundingClientRect().x;
    return [input, button]
      .map((el) => el.getBoundingClientRect())
      .map((box) => [box.x - origin, box.width, box.height].join(" "));
  };
  return { group, input, button, sent, status, sizes };
}

const mark = (button: HTMLButtonElement) => button.querySelector<HTMLElement>(":scope > .sent")!;

test("a send the caller holds goes pending, then sent, then rest, without moving", async () => {
  const { group, input, button, sent, status, sizes } = await mount();
  group.addEventListener("send", () => (group.state = "pending"));
  const rest = sizes();

  button.click();
  await expect.poll(() => group.dataset.state).toBe("pending");
  expect([button.disabled, button.getAttribute("aria-busy")]).toEqual([true, "true"]);
  expect(button.querySelector(".busy canvas")).toBeTruthy();
  expect(input.readOnly).toBe(true);
  expect(sizes()).toEqual(rest);
  input.focus();
  await userEvent.keyboard("{Enter}");
  expect(sent).toEqual(["z1qzal"]);

  group.state = "done";
  await expect.poll(() => group.dataset.state).toBe("done");
  expect(status()).toBe("Sent");
  expect(mark(button).textContent).toBe("");
  expect(mark(button).querySelector("svg")).toBeTruthy();
  const note = group.querySelector<HTMLElement>(":scope > .tip > .note")!;
  expect(note.textContent).toBe("Sent");
  await expect.poll(() => note.style.visibility, { timeout: 1800 }).toBe("visible");
  expect(note.getBoundingClientRect().bottom).toBeLessThan(group.getBoundingClientRect().top);
  expect(mark(button).hasAttribute("data-on")).toBe(true);
  await expect.poll(() => getComputedStyle(mark(button)).opacity).toBe("1");
  expect(getComputedStyle(button).color).toBe("rgba(0, 0, 0, 0)");
  expect([button.disabled, button.getAttribute("aria-disabled")]).toEqual([false, "true"]);
  expect(input.readOnly).toBe(false);
  expect(sizes()).toEqual(rest);
  await userEvent.keyboard("{Enter}");
  expect(sent).toHaveLength(1);

  await expect.poll(() => group.state, POLL).toBe("idle");
  expect(status()).toBe("");
  expect(mark(button).hasAttribute("data-on")).toBe(false);
  expect(button.hasAttribute("aria-disabled")).toBe(false);
  expect(input.value).toBe("z1qzal");
  expect(sizes()).toEqual(rest);
});

test("a send nobody holds reads sent at once, and typing ends it", async () => {
  const { group, input, sent, status } = await mount();
  input.focus();
  await userEvent.keyboard("{Enter}");
  expect(sent).toEqual(["z1qzal"]);
  expect(group.state).toBe("done");
  await expect.poll(status).toBe("Sent");
  await userEvent.keyboard("a");
  expect(group.state).toBe("idle");
  await userEvent.keyboard("{Enter}");
  expect(sent).toHaveLength(2);
});

test("loading holds a send and releasing it claims nothing", async () => {
  const { group, input, button, status } = await mount();
  group.addEventListener("send", () => (group.loading = true));
  button.click();
  await expect.poll(() => group.dataset.state).toBe("pending");
  group.loading = false;
  await expect.poll(() => group.dataset.state).toBe("idle");
  expect(status()).toBe("");
  expect([button.disabled, input.readOnly, input.value]).toEqual([false, false, "z1qzal"]);
});

test("loading that did not come from a send leaves the field editable", async () => {
  const { group, input } = await mount();
  group.loading = true;
  await expect.poll(() => group.dataset.state).toBe("pending");
  expect(input.readOnly).toBe(false);
});

test("an error ends a pending send, is announced and keeps the value", async () => {
  const { group, input, button, status } = await mount();
  group.addEventListener("send", () => (group.state = "pending"));
  button.click();
  group.error = "The transfer failed. Try again.";
  await expect.poll(() => group.dataset.state).toBe("error");
  const message = group.querySelector(".message")!;
  expect(message.getAttribute("role")).toBe("alert");
  expect(message.textContent).toBe("The transfer failed. Try again.");
  expect([group.state, button.disabled, input.value, status()]).toEqual([
    "idle",
    false,
    "z1qzal",
    "",
  ]);
  expect(mark(button).hasAttribute("data-on")).toBe(false);
});

test("state error shows the default message until the value changes", async () => {
  const { group, input } = await mount();
  group.state = "error";
  await expect
    .poll(() => group.querySelector(".message")?.textContent)
    .toBe("Something went wrong");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  await userEvent.type(input, "a");
  await expect.poll(() => group.querySelector(".message")).toBeNull();
  expect(group.state).toBe("idle");
});

test("an empty field takes focus instead of sending, and disabled drops the done word", async () => {
  const { group, input, button, sent } = await mount(undefined, undefined, "");
  button.click();
  expect(sent).toEqual([]);
  expect(document.activeElement).toBe(input);
  group.state = "done";
  group.disabled = true;
  await expect.poll(() => group.dataset.state).toBe("disabled");
  expect(group.state).toBe("idle");
});

test("a keyboard press keeps focus in the group while pending", async () => {
  const { group, input, button } = await mount();
  group.addEventListener("send", () => (group.state = "pending"));
  input.focus();
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement).toBe(button);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => group.dataset.state).toBe("pending");
  expect(document.activeElement).toBe(input);
});

test("an fp-button action sends and shows the same states at one width", async () => {
  const { group, button, sent } = await mount(
    'appearance="coalesced"',
    "<fp-button>Go</fp-button>",
  );
  const host = group.querySelector("fp-button")!;
  const width = () => host.getBoundingClientRect().width;
  const rest = width();
  group.addEventListener("send", () => (group.state = "pending"));
  button.click();
  expect(sent).toEqual(["z1qzal"]);
  await expect.poll(() => host.querySelector("canvas")).toBeTruthy();
  expect(width()).toBe(rest);
  group.state = "done";
  await expect.poll(() => host.querySelector(".sent[data-on]")).toBeTruthy();
  await expect.poll(() => host.querySelector("canvas")).toBeNull();
  expect(group.querySelector(":scope > .tip > .note")!.textContent).toBe("Sent");
  expect(width()).toBe(rest);
});

test("the dispersed group keeps its drop while pending and pours only when done", async () => {
  document.documentElement.setAttribute("data-fp-speed", "4");
  const { group, input, button, sent, sizes } = await mount("");
  group.addEventListener("send", () => (group.state = "pending"));
  await expect.poll(() => input.style.width).not.toBe("");
  const rest = sizes();
  input.focus();
  await userEvent.keyboard("{Enter}");
  expect(sent).toEqual(["z1qzal"]);
  await expect.poll(() => group.dataset.state).toBe("pending");
  expect(group.querySelector(".row > canvas")).toBeTruthy();
  expect(button.querySelector(".busy canvas")).toBeTruthy();
  expect([group.phase, input.value, input.readOnly]).toEqual(["born", "z1qzal", true]);
  expect(sizes()).toEqual(rest);
  await userEvent.keyboard("{Enter}");
  expect(sent).toHaveLength(1);

  group.state = "done";
  await expect.poll(() => group.phase).toBe("sending");
  expect(input.value).toBe("");
  expect(button.querySelector(".busy")).toBeNull();
  await expect.poll(() => group.querySelector(".row > [role='status']")!.textContent).toBe("Sent");
  await expect.poll(() => group.state, POLL).toBe("idle");
  expect(group.dataset.state).toBe("idle");
});

test("a failed dispersed send keeps the value and can be retried", async () => {
  const { group, input, button, sent } = await mount("");
  group.addEventListener("send", () => {
    group.error = "";
    group.state = "pending";
  });
  await expect.poll(() => input.style.width).not.toBe("");
  input.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => group.dataset.state).toBe("pending");
  group.error = "The transfer failed. Try again.";
  await expect.poll(() => group.dataset.state).toBe("error");
  expect([group.phase, input.value, input.readOnly]).toEqual(["born", "z1qzal", false]);
  expect(button.querySelector(".busy")).toBeNull();
  expect(input.classList.contains("fp-error-ring--ink")).toBe(true);
  await userEvent.keyboard("{Enter}");
  expect(sent).toEqual(["z1qzal", "z1qzal"]);
  await expect.poll(() => group.dataset.state).toBe("pending");
});

test("the dispersed group occupies what it draws", async () => {
  const { group, input, button } = await mount("");
  const host = () => group.getBoundingClientRect();
  await expect.poll(() => input.getBoundingClientRect().left - host().left).toBeCloseTo(0, 0);
  expect(button.getBoundingClientRect().right - host().left).toBeCloseTo(321, 0);
  group.parentElement!.style.width = "300px";
  await expect.poll(() => button.getBoundingClientRect().right - host().right).toBeCloseTo(0, 0);
  expect(input.getBoundingClientRect().left - host().left).toBeCloseTo(0, 0);
});

test("the empty room around the drop lets clicks reach what is above", async () => {
  document.body.innerHTML = `<div style="width: 24rem; padding-top: 6rem"><button id="above" type="button" style="display: block; width: 100%; height: 2rem">Above</button><fp-input-group><input aria-label="Recipient" /><button type="button">Send</button></fp-input-group></div>`;
  await tick();
  const above = document.querySelector("#above")!;
  const input = document.querySelector("fp-input-group input")!;
  await expect.poll(() => (input as HTMLInputElement).style.width).not.toBe("");
  const box = above.getBoundingClientRect();
  expect(document.elementFromPoint(box.x + 40, box.bottom - 4)).toBe(above);
});

test("reduced motion shows and announces the done word in the dispersed group", async () => {
  await reducedMotion("reduce");
  document.documentElement.setAttribute("data-fp-speed", "4");
  const { group, input, button, sizes } = await mount("");
  group.addEventListener("send", () => (group.state = "pending"));
  const rest = sizes();
  input.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => group.dataset.state).toBe("pending");
  expect(group.querySelector("canvas:not(.spinner)")).toBeNull();
  expect(button.querySelector(".busy canvas")).toBeTruthy();
  group.state = "done";
  await expect.poll(() => button.textContent).toBe("Sent");
  expect(group.querySelector(".row > [role='status']")!.textContent).toBe("Sent");
  expect(sizes()).toEqual(rest);
  await expect.poll(() => group.state, POLL).toBe("idle");
  expect(button.textContent).toBe("Send");
});
