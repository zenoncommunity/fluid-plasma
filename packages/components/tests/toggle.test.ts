import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { resolved, tick } from "./styles.ts";

import { FpButtonGroup } from "../src/components/button-group.ts";
import { FpButton } from "../src/components/button.ts";
import { FpOption } from "../src/components/option.ts";
import { FpSelect } from "../src/components/select.ts";
import { FpToggleButton, FpToggleGroup } from "../src/components/toggle-group.ts";

FpButton.define();
FpButtonGroup.define();
FpOption.define();
FpSelect.define();
FpToggleButton.define();
FpToggleGroup.define();

const control = (el: Element): HTMLButtonElement => el.querySelector("button")!;
const toggles = (el: Element): FpToggleButton[] => [
  ...el.querySelectorAll<FpToggleButton>("fp-toggle-button"),
];
const GROUP = `<fp-toggle-group label="Action" value="Send">
  <fp-toggle-button>Send</fp-toggle-button>
  <fp-toggle-button>Receive</fp-toggle-button>
  <fp-toggle-button disabled>Fuse</fp-toggle-button>
</fp-toggle-group>`;
const CHIPS = `<fp-toggle-group variant="chips" selection="multiple" total="24" unit="blocks">
  <fp-toggle-button count="7" pressed>Transfers</fp-toggle-button>
  <fp-toggle-button count="6">Staking</fp-toggle-button>
</fp-toggle-group>`;

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("button group is a named group with an orientation", async () => {
  const el = await mount<FpButtonGroup>(
    `<fp-button-group label="Range"><fp-button>Day</fp-button><fp-button>Week</fp-button></fp-button-group>`,
  );
  expect(el.getAttribute("role")).toBe("group");
  expect(el.getAttribute("aria-label")).toBe("Range");
  el.orientation = "vertical";
  el.setAttribute("orientation", "vertical");
  await tick();
  expect(getComputedStyle(el).flexDirection).toBe("column");
});

test("a lone toggle flips, reports and ignores clicks when disabled", async () => {
  const el = await mount<FpToggleButton>(`<fp-toggle-button icon="star">Watch</fp-toggle-button>`);
  const changes = vi.fn();
  el.addEventListener("change", (event) => changes((event as CustomEvent).detail));
  expect(control(el).getAttribute("aria-pressed")).toBe("false");
  await userEvent.click(control(el));
  expect(el.pressed).toBe(true);
  expect(control(el).getAttribute("aria-pressed")).toBe("true");
  expect(el.querySelector('[data-fp-part="check"]')).not.toBeNull();
  expect(changes).toHaveBeenCalledWith({ pressed: true, value: "Watch" });
  el.disabled = true;
  await tick();
  control(el).click();
  expect(el.pressed).toBe(true);
});

test("single group keeps one choice and roves with arrows past disabled toggles", async () => {
  const el = await mount<FpToggleGroup>(GROUP);
  const [send, receive, fuse] = toggles(el);
  expect(el.getAttribute("role")).toBe("group");
  expect(send!.pressed).toBe(true);
  expect([send, receive].map((t) => control(t!).tabIndex)).toEqual([0, -1]);
  control(send!).focus();
  await userEvent.keyboard("[ArrowRight]");
  expect(document.activeElement).toBe(control(receive!));
  await userEvent.keyboard("[Enter]");
  expect(el.value).toBe("Receive");
  expect(send!.pressed).toBe(false);
  await userEvent.keyboard("[Enter]");
  expect(el.value).toBe("Receive");
  await userEvent.keyboard("[ArrowRight]");
  expect(document.activeElement).toBe(control(send!));
  expect(control(fuse!).disabled).toBe(true);
});

test("multiple group toggles each and follows a new value", async () => {
  const el = await mount<FpToggleGroup>(
    GROUP.replace("<fp-toggle-group", "$& selection='multiple'"),
  );
  const changes: string[] = [];
  el.addEventListener("change", (event) => changes.push((event as CustomEvent).detail.value));
  control(toggles(el)[1]!).click();
  expect(el.value).toBe("Send,Receive");
  expect(changes).toEqual(["Send,Receive"]);
  el.value = "Receive";
  await tick();
  expect(toggles(el).map((t) => t.pressed)).toEqual([false, true, false]);
});

test("chips mount liquid chips, mirror the selection and dispose", async () => {
  await moving();
  const el = await mount<FpToggleGroup>(CHIPS);
  const stage = el.querySelector<HTMLElement>('[data-fp-part="stage"]')!;
  await until(() => stage.getAttribute("data-fp-motion") === "liquid-chips");
  const chips = [...stage.querySelectorAll("button")];
  expect(chips.map((c) => c.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
  chips[1]!.click();
  await tick();
  expect(el.value).toBe("Transfers,Staking");
  expect(toggles(el)[1]!.pressed).toBe(true);
  el.value = "";
  await tick();
  expect(chips.map((c) => c.getAttribute("aria-pressed"))).toEqual(["false", "false"]);
  el.remove();
  expect(el.querySelector("canvas")).toBeNull();
  expect(el.querySelector('[data-fp-part="stage"]')).toBeNull();
});

test("chips fall back to static toggle buttons under reduced motion", async () => {
  const el = await mount<FpToggleGroup>(CHIPS);
  await until(() => el.querySelectorAll('[data-fp-part="stage"] button').length === 2);
  expect(el.querySelector("canvas")).toBeNull();
});

const sized = (size: string): string => `<fp-toggle-group label="Range" value="30D">
  <fp-toggle-button ${size}>30D</fp-toggle-button>
  <fp-toggle-button ${size}>90D</fp-toggle-button>
</fp-toggle-group>`;
const height = (el: Element): number => el.getBoundingClientRect().height;
const thumbOf = (el: Element): DOMRect =>
  el.querySelector('[data-fp-part="thumb"]')!.getBoundingClientRect();

test("a group of small toggles is a compact track with a matching thumb", async () => {
  const el = await mount<FpToggleGroup>(sized(`size="s"`));
  const [first, second] = toggles(el).map(control);
  expect(height(first!)).toBe(24);
  expect(height(el)).toBe(32);
  expect(thumbOf(el)).toEqual(first!.getBoundingClientRect());
  await userEvent.click(second!);
  await tick();
  expect(thumbOf(el)).toEqual(second!.getBoundingClientRect());
});

test("a small grouped toggle takes presses 4px above and below its body", async () => {
  const el = await mount<FpToggleGroup>(sized(`size="s"`));
  const first = control(toggles(el)[0]!);
  const box = first.getBoundingClientRect();
  const middle = box.left + box.width / 2;
  expect(document.elementFromPoint(middle, box.top - 3)).toBe(first);
  expect(document.elementFromPoint(middle, box.bottom + 3)).toBe(first);
});

test("the default group keeps 36px segments", async () => {
  const el = await mount<FpToggleGroup>(sized(""));
  expect(height(control(toggles(el)[0]!))).toBe(36);
  expect(height(el)).toBe(44);
});

test("changing a segment size moves the thumb with it", async () => {
  const el = await mount<FpToggleGroup>(sized(""));
  for (const button of toggles(el)) button.setAttribute("size", "s");
  await tick();
  expect(thumbOf(el).height).toBe(24);
});

test("an xs select is as tall as a small group and other sizes keep their heights", async () => {
  const heights: Record<string, number> = {};
  for (const size of ["xs", "s", "m"]) {
    const el = await mount<FpSelect>(
      `<fp-select label="Range" size="${size}" hide-label value="a"><fp-option value="a">30D</fp-option></fp-select>`,
    );
    heights[size] = Math.round(height(el.shadowRoot!.querySelector("[data-fp-part='field']")!));
  }
  const medium = Math.round(parseFloat(resolved("height", "var(--fp-control-height-s)")));
  expect(heights).toEqual({ xs: 32, s: 36, m: medium });
});

test("a text toggle's liquid fill follows presses that never hover", async () => {
  await moving();
  const el = await mount<FpToggleButton>(
    `<fp-toggle-button label="Watch">Watch</fp-toggle-button>`,
  );
  await until(() => el.querySelector('canvas[data-fp-part="liquid"]') !== null);
  const canvas = el.querySelector<HTMLCanvasElement>('canvas[data-fp-part="liquid"]')!;
  const lime = (): number => {
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 200 && data[i + 1] > 180 && data[i] < 180 && data[i + 2] < 140) count++;
    }
    return count;
  };
  control(el).style.inlineSize = "160px";
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(lime()).toBe(0);
  control(el).click();
  await until(() => lime() > 200);
  control(el).click();
  await until(() => lime() === 0);
});

const part = (el: Element, name: string): Element | null =>
  el.querySelector(`[data-fp-part="${name}"]`);
const splashState = (el: Element): string | null => el.getAttribute("data-splash");

test.each([
  ["an icon name", `<fp-toggle-button icon="star" label="Watch"></fp-toggle-button>`],
  [
    "a slotted svg",
    `<fp-toggle-button label="Watch"><svg width="18" height="18"><rect width="18" height="18"/></svg></fp-toggle-button>`,
  ],
  [
    "a slotted fp-icon",
    `<fp-toggle-button label="Watch"><fp-icon name="check"></fp-icon></fp-toggle-button>`,
  ],
])("a lone toggle with %s is a circle that splashes and comes to rest", async (_, markup) => {
  await moving();
  const el = await mount<FpToggleButton>(markup);
  const button = control(el);
  expect(splashState(el)).toBe("rest");
  expect([button.offsetWidth, button.offsetHeight]).toEqual([40, 40]);
  button.click();
  expect(splashState(el)).toBe("moving");
  expect(part(el, "wet")!.getAttribute("aria-hidden")).toBe("true");
  expect(part(el, "wet")!.children.length).toBeGreaterThan(0);
  await until(() => splashState(el) === "rest");
  expect(part(el, "wet")).toBeNull();
  expect(button.querySelector<HTMLElement>(":scope > [data-fp-part]")!.style.clipPath).toBe("");
  expect(button.getAttribute("aria-pressed")).toBe("true");
});

test("a programmatic press splashes and a resting toggle schedules no frames", async () => {
  await moving();
  const el = await mount<FpToggleButton>(
    `<fp-toggle-button icon="star" label="Watch"></fp-toggle-button>`,
  );
  el.pressed = true;
  await until(() => splashState(el) === "moving");
  await until(() => splashState(el) === "rest");
  await new Promise((resolve) => setTimeout(resolve, 100));
  const frames = vi.spyOn(window, "requestAnimationFrame");
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(frames).not.toHaveBeenCalled();
  frames.mockRestore();
});

test("text added or removed after mount swaps the splash and the liquid fill", async () => {
  await moving();
  const el = await mount<FpToggleButton>(
    `<fp-toggle-button icon="star" label="Watch" pressed></fp-toggle-button>`,
  );
  expect(splashState(el)).toBe("rest");
  el.append("Watch");
  await until(() => splashState(el) === null && part(el, "check") !== null);
  await until(() => el.querySelectorAll('canvas[data-fp-part="liquid"]').length === 1);
  part(el, "text")!.textContent = "";
  await until(() => splashState(el) === "rest" && part(el, "check") === null);
  expect(el.querySelectorAll('canvas[data-fp-part="liquid"]')).toHaveLength(1);
  el.textContent = "Watch";
  await until(() => splashState(el) === null && control(el) !== null);
});

test("splash leaves nothing behind when disabled, removed or motion is reduced", async () => {
  await moving();
  const el = await mount<FpToggleButton>(
    `<fp-toggle-button icon="star" label="Watch"></fp-toggle-button>`,
  );
  control(el).click();
  await still();
  await until(() => splashState(el) === null);
  expect(el.querySelector("canvas")).toBeNull();
  expect(part(el, "wet")).toBeNull();
  await moving();
  await until(() => splashState(el) === "rest");
  el.disabled = true;
  await until(() => splashState(el) === null);
  expect(el.querySelector("canvas")).toBeNull();
  el.disabled = false;
  await until(() => splashState(el) === "rest");
  control(el).click();
  el.remove();
  expect(el.querySelector("canvas")).toBeNull();
  expect(part(el, "wet")).toBeNull();
});

test("icon-only toggles in a group keep the group look", async () => {
  await moving();
  const el = await mount<FpToggleGroup>(
    `<fp-toggle-group label="View" value="list"><fp-toggle-button icon="list" label="List" value="list"></fp-toggle-button><fp-toggle-button icon="image" label="Pictures" value="pictures"></fp-toggle-button></fp-toggle-group>`,
  );
  control(toggles(el)[1]!).click();
  expect(el.value).toBe("pictures");
  expect(el.querySelector("canvas")).toBeNull();
  expect(el.querySelector("[data-splash], [data-round]")).toBeNull();
});
