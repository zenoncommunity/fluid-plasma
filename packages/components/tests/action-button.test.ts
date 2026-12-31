import { afterEach, beforeEach, expect, test, vi } from "vitest";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpActionButton } from "../src/components/action-button.ts";

FpActionButton.define();

const part = (el: Element, name: string): HTMLElement | null =>
  el.querySelector(`[data-fp-part="${name}"]`);

beforeEach(moving);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("action button mounts the liquid pill and reports a press once", async () => {
  const el = await mount<FpActionButton>(`<fp-action-button label="Send"></fp-action-button>`);
  const stage = part(el, "stage")!;
  expect(stage.getAttribute("data-fp-motion")).toBe("liquid-button");
  expect(stage.querySelector("canvas")).not.toBeNull();
  const actions = vi.fn();
  el.addEventListener("action", actions);
  const button = stage.querySelector("button")!;
  expect(button.textContent).toBe("Send");
  button.click();
  button.click();
  expect(actions).toHaveBeenCalledTimes(1);
});

test("action button holds on pending, shows the error and recovers", async () => {
  const el = await mount<FpActionButton>(`<fp-action-button label="Send"></fp-action-button>`);
  el.addEventListener("action", () => (el.state = "pending"), { once: true });
  part(el, "stage")!.querySelector("button")!.click();
  await tick();
  expect(part(el, "stage")).toBeNull();
  expect(part(el, "still")!.getAttribute("aria-busy")).toBe("true");
  expect(el.querySelector("fp-spinner")).not.toBeNull();
  el.error = "Not enough plasma";
  el.state = "error";
  await tick();
  expect(part(el, "message")!.textContent).toBe("Not enough plasma");
  part(el, "still")!.click();
  await tick();
  expect(el.state).toBe("idle");
  expect(part(el, "stage")).not.toBeNull();
});

test("action button plays done and returns to idle under reduced motion", async () => {
  await still();
  const el = await mount<FpActionButton>(`<fp-action-button label="Send"></fp-action-button>`);
  expect(el.querySelector("canvas")).toBeNull();
  el.state = "done";
  await tick();
  expect(part(el, "stage")!.querySelector("button")!.textContent).toBe("Sent");
  await until(() => el.state === "idle", 400);
});

test("action button is inert when disabled and cleans up on disconnect", async () => {
  const el = await mount<FpActionButton>(`<fp-action-button disabled>Send</fp-action-button>`);
  expect(el.label).toBe("Send");
  expect((part(el, "still") as HTMLButtonElement).disabled).toBe(true);
  el.disabled = false;
  await tick();
  const stage = part(el, "stage")!;
  el.remove();
  expect(el.querySelector("canvas")).toBeNull();
  expect(stage.hasAttribute("data-fp-motion")).toBe(false);
  document.body.append(el);
  await tick();
  expect(el.querySelectorAll('[data-fp-part="stage"]')).toHaveLength(1);
});
