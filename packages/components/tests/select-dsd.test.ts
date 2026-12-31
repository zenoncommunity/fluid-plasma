import { expect, test } from "vitest";

import { FpOption } from "../src/components/option.ts";
import { FpSelect } from "../src/components/select.ts";
import { serializeOpenDsd } from "../src/runtime/dsd.ts";

FpOption.define();
FpSelect.define();

function makeSelect(): FpSelect {
  const el = document.createElement("fp-select") as FpSelect;
  el.setAttribute("name", "fruit");
  el.setAttribute("placeholder", "Pick");
  el.setAttribute("value", "banana");
  for (const fruit of ["apple", "banana", "cherry"]) {
    const opt = document.createElement("fp-option") as FpOption;
    opt.value = fruit;
    opt.textContent = fruit[0]!.toUpperCase() + fruit.slice(1);
    el.appendChild(opt);
  }
  document.body.appendChild(el);
  return el;
}

test("DSD round-trip: prerendered markup parses and upgrades without flicker", async () => {
  const el = makeSelect();
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  const dsd = serializeOpenDsd(el);
  expect(dsd).toContain('<template shadowrootmode="open">');
  expect(dsd).toContain('role="combobox"');
  expect(dsd).toMatch(/aria-selected="true"/);
  expect(dsd).toMatch(/<fp-select [^>]*hydrated="/);

  el.remove();

  const parsed = new DOMParser().parseFromString(`<body>${dsd}</body>`, "text/html");
  const host = parsed.body.querySelector("fp-select") as HTMLElement & {
    shadowRoot: ShadowRoot | null;
  };
  const dsdTemplate = host.querySelector(":scope > template[shadowrootmode='open']");
  expect(dsdTemplate, "declarative shadow template present pre-upgrade").toBeTruthy();
  expect(host.shadowRoot).toBeNull();
  expect(dsdTemplate!.getAttribute("shadowrootmode")).toBe("open");
  const root = host.attachShadow({ mode: "open" });
  root.append((dsdTemplate as HTMLTemplateElement).content.cloneNode(true));
  dsdTemplate!.remove();

  const prerenderedState = root
    .querySelector("[data-fp-part='field']")!
    .getAttribute("aria-expanded");
  expect(prerenderedState).toBe("false");

  customElements.upgrade(host);
  await new Promise((resolve) => setTimeout(resolve, 0));

  const field = root.querySelector("[data-fp-part='field']")!;
  expect(field.getAttribute("aria-expanded")).toBe("false");
  expect(host.getAttribute("hydrated")).toBe("");
  expect(root.querySelectorAll("[data-fp-part='panel']").length).toBe(1);
  const slot = root.querySelector<HTMLSlotElement>("slot[data-fp-part='items']")!;
  expect(slot.assignedElements().length).toBe(3);
});
