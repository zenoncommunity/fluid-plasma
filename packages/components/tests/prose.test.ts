import { expect, test } from "vitest";

import { resolved } from "./styles.ts";

import { FpProse } from "../src/components/prose.ts";
FpProse.define();

function make(markup: string): FpProse {
  const el = document.createElement("fp-prose") as FpProse;
  el.innerHTML = markup;
  document.body.appendChild(el);
  return el;
}

const ARTICLE = `
  <h1>Fluid Plasma</h1>
  <p class="fp-lead">Progressive web components on a token contract.</p>
  <p>Prose rhythm derives from three controls: size, leading, and heading flow.</p>
  <h2>Rhythm</h2>
  <ul><li>One-way block flow</li><li>Headings own the space below them</li></ul>
  <pre><code>const orb = dots(12)</code></pre>
  <p>Inline <code>0xdeadbeef</code> uses the technical family.</p>
`;

test("preserves child nodes exactly on connect (no re-render of content)", () => {
  const host = document.createElement("fp-prose");
  host.innerHTML = ARTICLE;
  const childrenBefore = Array.from(host.children);
  document.body.appendChild(host);
  expect(Array.from(host.children)).toEqual(childrenBefore);
  expect(host.shadowRoot).toBeNull();
});

test("adds no style element across reconnects", () => {
  const el = make(ARTICLE);
  el.remove();
  document.body.appendChild(el);
  expect(el.querySelector("style")).toBeNull();
});

test("prose tokens drive size, leading and block flow", () => {
  const el = make(ARTICLE);
  const style = getComputedStyle(el);
  expect(style.fontSize).toBe(resolved("font-size", "var(--fp-prose-size)"));
  const paragraph = el.querySelectorAll("p")[1]!;
  expect(getComputedStyle(paragraph).marginBlockStart).toBe(
    resolved("margin-block-start", "var(--fp-prose-flow)", paragraph.parentElement!),
  );
  expect(getComputedStyle(paragraph).marginBlockEnd).toBe("0px");
});

test("headings own the space below them (one-way flow)", () => {
  const el = make(ARTICLE);
  const heading = el.querySelector("h2")!;
  const after = heading.nextElementSibling!;
  expect(getComputedStyle(el.querySelector("h1")!).marginBlockStart).toBe("0px");
  expect(getComputedStyle(heading).marginBlockEnd).toBe("0px");
  expect(getComputedStyle(after).marginBlockStart).toBe(getComputedStyle(after).fontSize);
});

test("inline code sits on silica and fenced blocks are ink with the top light", () => {
  const el = make(ARTICLE);
  const family = resolved("font-family", "var(--fp-font-code)");
  expect(family).toContain("CodexMono");
  const inline = getComputedStyle(el.querySelector("p > code")!);
  const block = getComputedStyle(el.querySelector("pre")!);
  expect([inline.fontFamily, block.fontFamily]).toEqual([family, family]);
  expect(inline.backgroundColor).toBe(resolved("background-color", "var(--fp-silica-4)"));
  expect(block.backgroundColor).toBe(resolved("background-color", "var(--fp-ink)"));
  expect(block.borderTopWidth).toBe("0px");
  expect(block.boxShadow).toContain("inset");
});

test("links are accent-colored and underlined with a focus halo", () => {
  const el = make('<p>See the <a href="#rhythm">rhythm</a> notes.</p>');
  const a = el.querySelector("a")!;
  a.focus({ focusVisible: true } as FocusOptions);
  const style = getComputedStyle(a);
  expect(style.textDecorationLine).toContain("underline");
  expect(style.color).toBe(resolved("color", "var(--fp-accent)"));
  expect(style.boxShadow).not.toBe("none");
});
