import { expect, test } from "vitest";
import { FpBase } from "../src/runtime/fp-base.ts";
import {
  checkValidity,
  internals,
  reportValidity,
  setFormValue,
  setValidity,
} from "../src/runtime/internals.ts";

const warnings: string[] = [];
console.warn = (msg: unknown) => warnings.push(String(msg));

class FpInputProbe extends FpBase {
  static override tagName = "fp-input-probe";
  static formAssociated = true;

  value = "";
}

FpInputProbe.define();

test("internals caches a single ElementInternals instance per host", () => {
  const el = document.createElement("fp-input-probe") as FpInputProbe;
  document.body.appendChild(el);
  const first = internals(el);
  expect(first).toBeTruthy();
  expect(internals(el)).toBe(first);
});

test("setFormValue contributes to form submission (FormData)", () => {
  const form = document.createElement("form");
  const el = document.createElement("fp-input-probe") as FpInputProbe;
  el.setAttribute("name", "probe");
  form.appendChild(el);
  document.body.appendChild(form);
  setFormValue(el, "submitted");
  expect(new FormData(form).get("probe")).toBe("submitted");
});

test("setValidity drives checkValidity, reportValidity, and the form gate", () => {
  const el = document.createElement("fp-input-probe") as FpInputProbe;
  document.body.appendChild(el);
  expect(checkValidity(el), "valid by default").toBe(true);
  setValidity(el, { valueMissing: true }, "A value is required");
  expect(checkValidity(el), "invalid after flags set").toBe(false);
  expect(reportValidity(el)).toBe(false);
  setValidity(el, {});
  expect(checkValidity(el), "flags cleared").toBe(true);
});

test("internals returns null with a dev warning for non-form-associated hosts", () => {
  const host = document.createElement("section");
  expect(internals(host)).toBeNull();
  expect(warnings.filter((w) => w.includes("formAssociated"))).toHaveLength(1);
});
