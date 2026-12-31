import { expect, test } from "vitest";

import "@znn/fp-icons";

import { tick } from "./styles.ts";

import { FpPageTitle } from "../src/components/page-title.ts";
FpPageTitle.define();

async function make(attrs: Record<string, string> = {}): Promise<FpPageTitle> {
  const el = document.createElement("fp-page-title") as FpPageTitle;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = `
    <span slot="eyebrow">Actions</span>
    <h1 slot="title">Button</h1>
    <p slot="description">Starts an action.</p>`;
  document.body.replaceChildren(el);
  await tick();
  return el;
}

test("authored slots stay, and there is no code line without code", async () => {
  const el = await make();
  expect(el.querySelector("h1")!.textContent).toBe("Button");
  expect(el.querySelector("button")).toBeNull();
});

test("code renders a named copy button before the description", async () => {
  const el = await make({ code: "<fp-button>" });
  const button = el.querySelector("button")!;
  expect(button.textContent).toBe("<fp-button>");
  expect(button.getAttribute("aria-label")).toBe("Copy <fp-button>");
  expect(el.querySelector('[data-fp-part="code-line"]')!.nextElementSibling!.localName).toBe("p");
  el.code = "<fp-tabs>";
  await el.updateComplete;
  expect(el.querySelectorAll("button")).toHaveLength(1);
  expect(el.querySelector("button")!.textContent).toBe("<fp-tabs>");
});

test("copy writes the code and announces it", async () => {
  const el = await make({ code: "z1qxy" });
  let written = "";
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text: string) => void (written = text) },
  });
  let events = 0;
  el.addEventListener("code-copy", () => events++);
  el.querySelector("button")!.click();
  await tick();
  expect(written).toBe("z1qxy");
  expect(events).toBe(1);
  expect(el.hasAttribute("data-copied")).toBe(true);
  expect(el.querySelector('[role="status"]')!.textContent).toBe("Copied");
});

test("a refused clipboard shows the failed state", async () => {
  const el = await make({ code: "z1qxy" });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: () => Promise.reject(new Error("denied")) },
  });
  el.querySelector("button")!.click();
  await tick();
  expect(el.hasAttribute("data-failed")).toBe(true);
  expect(el.querySelector('[role="status"]')!.textContent).toBe("Couldn't copy");
});
