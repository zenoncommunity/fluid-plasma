import { FP_HYDRATED, FpButton } from "@znn/fp";
import { expect, test } from "vitest";

FpButton.define();

test("fresh consumer: bare-specifier import renders fp-button from markup", async () => {
  const el = document.createElement("fp-button") as FpButton;
  el.textContent = "Hello plasma";
  document.body.appendChild(el);
  await el.updateComplete;
  expect(el.getAttribute("data-fp-component"), "runtime marked the host").toBe("fp-button");
  expect(el.getAttribute(FP_HYDRATED), "hydrated after connect").toBe("");
  const btn = el.querySelector("button");
  expect(btn, "light-DOM button rendered").toBeTruthy();
  expect(btn!.textContent?.trim()).toBe("Hello plasma");
});
