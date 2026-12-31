import { afterAll, beforeAll, expect, test } from "vitest";

import { until } from "./overlay-helpers.ts";

import type { FpIcon } from "@znn/fp-icons";
import type { FpChatComposer } from "../src/components/chat-composer.ts";
import type { FpCode } from "../src/components/code.ts";
import type { FpPillarReel } from "../src/components/pillar-reel.ts";
import type { FpZts } from "../src/components/zts.ts";

const PILLARS = [{ name: "Anvil", weight: 1, epoch: "1/1", rank: 1 }];
const REFERENCES = [{ chip: "pillar", text: "Anvil" }] as const;

const early = <T extends HTMLElement>(tag: string, set: object, connect = true): T => {
  const el = document.createElement(tag) as T;
  Object.assign(el, set);
  if (connect) document.body.append(el);
  return el;
};

let reel: FpPillarReel;
let composer: FpChatComposer;
let coin: FpZts;
let second: FpZts;
let attributed: FpZts;
let detached: FpZts;
let icon: FpIcon;
let loose: FpIcon;
let code: FpCode;

beforeAll(async () => {
  for (const tag of ["fp-pillar-reel", "fp-zts", "fp-icon", "fp-code", "fp-chat-composer"]) {
    expect(customElements.get(tag), tag).toBeUndefined();
  }
  reel = early("fp-pillar-reel", { pillars: PILLARS });
  composer = early("fp-chat-composer", { references: REFERENCES });
  coin = early("fp-zts", { token: "qsr" });
  second = early("fp-zts", { token: "qsr", label: "QSR" });
  attributed = document.createElement("fp-zts") as FpZts;
  attributed.setAttribute("token", "zts");
  attributed.token = "qsr";
  document.body.append(attributed);
  detached = early("fp-zts", { token: "qsr" }, false);
  icon = early("fp-icon", { name: "star", weight: "bold", size: "2rem", mirror: true });
  loose = early("fp-icon", { name: "star" }, false);
  code = early("fp-code", { code: "const a = 1;" });

  await import("@znn/fp-icons");
  await import("../src/components/pillar-reel.ts");
  await import("../src/components/chat-composer.ts");
  await import("../src/components/zts.ts");
  const { FpCode } = await import("../src/components/code.ts");
  FpCode.define();
  await reel.updateComplete;
});

afterAll(() => document.body.replaceChildren());

test("reactive properties set before upgrade are kept", async () => {
  expect(reel.pillars).toEqual(PILLARS);
  expect(reel.querySelector('[aria-current="true"]')!.textContent).toContain("Anvil");
  expect(composer.references).toEqual(REFERENCES);
  expect(composer.querySelector('[data-fp-part="references"] fp-badge')!.textContent).toBe("Anvil");
  for (const el of [coin, second, attributed]) {
    expect(el.token).toBe("qsr");
    expect(el.getAttribute("token")).toBe("qsr");
  }
  expect(second.getAttribute("aria-label")).toBe("QSR");
  document.body.append(detached);
  await detached.updateComplete;
  expect(detached.getAttribute("token")).toBe("qsr");
});

test("reactive properties stay live after upgrade", async () => {
  coin.token = "znn";
  await coin.updateComplete;
  expect(coin.getAttribute("token")).toBe("znn");
});

test("accessors set before upgrade are kept", async () => {
  await until(() => code.textContent!.includes("const a = 1;"));
  expect(Object.hasOwn(code, "code")).toBe(false);
  expect(code.code).toBe("const a = 1;");
});

test("fp-icon properties set before upgrade become attributes", () => {
  expect(icon.getAttribute("name")).toBe("star");
  expect(icon.getAttribute("weight")).toBe("bold");
  expect(icon.getAttribute("size")).toBe("2rem");
  expect(icon.hasAttribute("mirror")).toBe(true);
  expect(icon.querySelector("svg")!.style.width).toBe("2rem");
  customElements.upgrade(loose);
  expect(loose.getAttribute("name")).toBe("star");
  loose.name = "x";
  expect(loose.getAttribute("name")).toBe("x");
});
