import { expect, test } from "vitest";

import "./styles.ts";

import { MOMENTUM_ART } from "../src/components/momentum-art.ts";
import { STACK_PRESETS } from "../src/components/momentum-stack-art.ts";
import { FpMomentumStack } from "../src/components/momentum-stack.ts";
import { FpMomentum } from "../src/components/momentum.ts";
FpMomentum.define();
FpMomentumStack.define();

async function make<T extends FpMomentum | FpMomentumStack>(
  tag: string,
  attrs: Record<string, string> = {},
): Promise<T> {
  const el = document.createElement(tag) as T;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const drawn = (el: Element, layer: string) =>
  el.querySelectorAll(`g[data-fp-part="${layer}"] > path`).length;

test("every type and state draws its own art under its own name", async () => {
  const names = new Set<string>();
  for (const [type, states] of Object.entries(MOMENTUM_ART)) {
    for (const [state, art] of Object.entries(states)) {
      const el = await make<FpMomentum>("fp-momentum", { type, state });
      expect(el.querySelectorAll("svg path"), `${type} ${state}`).toHaveLength(art.shapes.length);
      expect(el.querySelector("svg")!.getAttribute("viewBox")).toBe(
        `0 0 ${art.width} ${art.height}`,
      );
      expect(el.getBoundingClientRect().width, `${type} ${state}`).toBeCloseTo(art.width, 0);
      expect(el.getAttribute("role")).toBe("img");
      names.add(el.getAttribute("aria-label")!);
      el.remove();
    }
  }
  expect(names.size).toBe(
    Object.values(MOMENTUM_ART).reduce((sum, states) => sum + Object.keys(states).length, 0),
  );
});

test("an empty state takes the type's first and a label replaces the name", async () => {
  const el = await make<FpMomentum>("fp-momentum");
  expect(el.getAttribute("aria-label")).toBe("Momentum, empty");
  el.type = "account";
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).toBe("Account block, send");
  el.state = "contract-call";
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).toBe("Account block, contract call");
  el.label = "Height 9,012,455";
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).toBe("Height 9,012,455");
});

test("an unknown type or state still draws a cube", async () => {
  const el = await make<FpMomentum>("fp-momentum", { type: "cube", state: "molten" });
  expect(el.getAttribute("aria-label")).toBe("Momentum, empty");
  expect(el.querySelectorAll("svg path").length).toBeGreaterThan(0);
});

test("each stack state composes its layers and names them", async () => {
  for (const [state, preset] of Object.entries(STACK_PRESETS)) {
    const el = await make<FpMomentumStack>("fp-momentum-stack", { state });
    expect(drawn(el, "momentum"), state).toBeGreaterThan(0);
    expect(drawn(el, "anchor") > 0, state).toBe(preset.anchor !== undefined);
    expect(drawn(el, "contract") > 0, state).toBe(preset.contract !== undefined);
    expect(drawn(el, "usage") > 0, state).toBe(preset.usage !== undefined);
    expect(el.getAttribute("aria-label")).toContain(`Momentum stack, ${state}`);
    expect(el.querySelectorAll("svg")).toHaveLength(1);
    el.remove();
  }
});

test("usage and shadow replace what the state implies, or remove it", async () => {
  const el = await make<FpMomentumStack>("fp-momentum-stack", { state: "anchored" });
  expect(el.getAttribute("aria-label")).toBe("Momentum stack, anchored, mostly plasma");
  el.usage = "all-pow";
  el.shadow = "selected";
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).toBe("Momentum stack, anchored, all PoW, selected shadow");
  el.usage = "none";
  el.shadow = "none";
  await el.updateComplete;
  expect(drawn(el, "usage")).toBe(0);
  expect(drawn(el, "shadow")).toBe(0);
  expect(el.getAttribute("aria-label")).toBe("Momentum stack, anchored, no shadow");
  el.usage = "";
  el.shadow = "";
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).toBe("Momentum stack, anchored, mostly plasma");
});

test("layers keep their order across state changes", async () => {
  const el = await make<FpMomentumStack>("fp-momentum-stack", { state: "momentum" });
  el.state = "pending";
  await el.updateComplete;
  const layers = [...el.querySelectorAll("svg > g")].map((g) => g.getAttribute("data-fp-part"));
  expect(layers).toEqual(["shadow", "anchor", "momentum", "usage", "contract"]);
});
