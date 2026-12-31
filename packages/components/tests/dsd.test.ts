import { expect, test } from "vitest";
import { hydrate, serializeOpenDsd, serializeShadowRoot } from "../src/runtime/dsd.ts";

test("serializeShadowRoot emits an open declarative template", () => {
  const host = document.createElement("fp-x") as HTMLElement & {
    shadowRoot: ShadowRoot;
  };
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = "<button data-fp-part='trigger'>Go</button>";
  const out = serializeShadowRoot(host);
  expect(out).toMatch(/^<template shadowrootmode="open">/);
  expect(out).toMatch(/data-fp-part='trigger'|data-fp-part="trigger"/);
  expect(out).toMatch(/<\/template>$/);
});

test("closed shadow roots serialize to nothing (open-only contract)", () => {
  const host = document.createElement("fp-x");
  host.attachShadow({ mode: "closed" });
  expect(serializeShadowRoot(host)).toBe("");
});

test("serializeOpenDsd wraps the host with escaped attributes", () => {
  const host = document.createElement("fp-x");
  host.setAttribute("label", 'say "hi" & go');
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = "<span>t</span>";
  const out = serializeOpenDsd(host);
  expect(out).toMatch(/^<fp-x /);
  expect(out).toMatch(/label="say &quot;hi&quot; &amp; go"/);
  expect(out).toMatch(/<template shadowrootmode="open"><span>t<\/span><\/template>/);
  expect(out).toMatch(/<\/fp-x>$/);
});

test("hydrate upgrades an unregistered host and preserves its root", () => {
  const host = document.createElement("fp-y");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = "<span>s</span>";
  const ok = hydrate(host);
  expect(ok).toBe(true);
  expect(host.shadowRoot, "root preserved").toBe(root);
  expect(host.shadowRoot!.textContent, "content preserved").toBe("s");
});

test("closed roots are undetectable and treated as unsupported", () => {
  const host = document.createElement("fp-z");
  host.attachShadow({ mode: "closed" });
  expect(serializeShadowRoot(host)).toBe("");
  expect(hydrate(host)).toBe(false);
});
