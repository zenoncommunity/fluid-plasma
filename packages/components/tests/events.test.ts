import { describe, expect, test } from "vitest";
import { emit } from "../src/runtime/events.ts";

describe("emit", () => {
  test("bubbles: true — reaches document listeners", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    let received: CustomEvent | null = null;
    const listener = (e: Event) => {
      received = e as CustomEvent;
    };
    document.addEventListener("fp-x", listener);
    emit(el, "fp-x");
    expect(received, "document listener fired").toBeTruthy();
    document.removeEventListener("fp-x", listener);
  });

  test("composed: true — detail crosses the shadow boundary intact", () => {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    const inner = document.createElement("button");
    root.appendChild(inner);
    document.body.appendChild(host);
    let detail: unknown = null;
    document.addEventListener("fp-shadow", (e) => (detail = (e as CustomEvent).detail));
    emit(inner, "fp-shadow", { detail: { n: 1 } });
    expect(detail, "detail survives composition to the document").toEqual({ n: 1 });
  });

  test("returns dispatch result and honors cancelable", () => {
    const el = document.createElement("div");
    el.addEventListener("fp-y", (e) => e.preventDefault());
    expect(emit(el, "fp-y", { cancelable: true })).toBe(false);
    expect(emit(el, "fp-y")).toBe(true);
  });
});
