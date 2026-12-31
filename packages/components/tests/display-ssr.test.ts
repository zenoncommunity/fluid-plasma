import { expect, test } from "vitest";

import { FpAvatar } from "../src/components/avatar.ts";
import { FpBadge } from "../src/components/badge.ts";
import { FpCard } from "../src/components/card.ts";
import { FpLabel } from "../src/components/label.ts";
import { FpProse } from "../src/components/prose.ts";
import { FpSpinner } from "../src/components/spinner.ts";
import { FpSurface } from "../src/components/surface.ts";
import { FpText } from "../src/components/text.ts";
FpText.define();
FpLabel.define();
FpProse.define();
FpSurface.define();
FpCard.define();
FpBadge.define();
FpAvatar.define();
FpSpinner.define();

const CASES: Array<{
  tag: string;
  setup: (el: HTMLElement) => void;
  probe: string;
  text?: false;
}> = [
  {
    tag: "fp-text",
    setup: (el) => {
      el.setAttribute("size", "display");
      el.innerHTML = "Zenon <em>mainnet</em>";
    },
    probe: "em",
  },
  {
    tag: "fp-label",
    setup: (el) => {
      el.setAttribute("for", "peer");
      el.textContent = "Peer identifier";
    },
    probe: "label[for='peer']",
  },
  {
    tag: "fp-prose",
    setup: (el) => {
      el.innerHTML =
        "<h1>Title</h1><p>Body copy <a href='#x'>link</a>.</p><pre><code>const x = 1</code></pre>";
    },
    probe: "pre",
  },
  {
    tag: "fp-surface",
    setup: (el) => {
      el.setAttribute("orbit", "2");
      el.innerHTML = "<p>Raised content</p>";
    },
    probe: "p",
  },
  {
    tag: "fp-card",
    setup: (el) => {
      el.innerHTML =
        "<div slot='media'><img alt='' src='data:' /></div><div slot='header'>Head</div><p>Body</p><div slot='actions'><button type='button'>Go</button></div>";
    },
    probe: "[slot='actions'] button",
  },
  {
    tag: "fp-badge",
    setup: (el) => {
      el.setAttribute("status", "success");
      el.innerHTML = "<b>Synced</b>";
    },
    probe: "b",
  },
  {
    tag: "fp-avatar",
    setup: (el) => {
      el.setAttribute("label", "Ada Lovelace");
      el.setAttribute("initials", "AL");
    },
    probe: "span[role='img']",
  },
  {
    tag: "fp-spinner",
    setup: (el) => {
      el.setAttribute("size", "l");
    },
    probe: "canvas[role='img']",
    text: false,
  },
];

test("every display primitive hydrates in light DOM (no shadow root, no scripts)", async () => {
  for (const { tag, setup } of CASES) {
    const el = document.createElement(tag);
    setup(el);
    document.body.appendChild(el);
    await (el as unknown as { updateComplete: Promise<void> }).updateComplete;
    expect(el.shadowRoot, `${tag} must stay light-DOM`).toBeNull();
    const html = el.outerHTML;
    expect(html, `${tag} serializes without scripts`).not.toContain("<script");
    expect(html, `${tag} serializes without declarative shadow DOM`).not.toContain(
      "shadowrootmode",
    );
    el.remove();
  }
});

test("serialized markup is plain HTML that renders without JavaScript", async () => {
  for (const { tag, setup, probe, text } of CASES) {
    const el = document.createElement(tag);
    setup(el);
    document.body.appendChild(el);
    await (el as unknown as { updateComplete: Promise<void> }).updateComplete;
    const html = el.outerHTML;
    el.remove();

    const parsed = new DOMParser().parseFromString(`<div id="nojs">${html}</div>`, "text/html");
    const root = parsed.getElementById("nojs")!;
    const host = root.querySelector(tag)!;
    expect(host, `${tag} present as an unknown element`).toBeTruthy();
    expect(host.constructor, `${tag} stays a plain HTMLElement without JS`).toBe(HTMLElement);
    expect(host.querySelector(probe), `${tag} probe ${probe} renders without JS`).toBeTruthy();
    if (text !== false) {
      expect(
        host.textContent?.trim().length,
        `${tag} text content survives serialization`,
      ).toBeGreaterThan(0);
    }
  }
});

test("no-JS document displays serialized text on screen", async () => {
  const el = document.createElement("fp-badge");
  el.setAttribute("status", "error");
  el.textContent = "Degraded";
  document.body.appendChild(el);
  await (el as unknown as { updateComplete: Promise<void> }).updateComplete;
  const html = el.outerHTML;
  el.remove();

  const iframe = document.createElement("iframe");
  iframe.sandbox.value = "allow-same-origin";
  document.body.appendChild(iframe);
  iframe.contentDocument!.write(html);
  const text = iframe.contentDocument!.body.textContent!;
  expect(text).toContain("Degraded");
  iframe.remove();
});

test("prose content nodes keep identity through serialize + rehydrate", () => {
  const source = "<h2>Section</h2><p>Paragraph one.</p><ul><li>Item</li></ul>";
  const first = document.createElement("fp-prose");
  first.innerHTML = source;
  document.body.appendChild(first);

  const second = document.createElement("fp-prose");
  second.innerHTML = first.innerHTML;
  document.body.appendChild(second);
  expect(second.querySelector("h2")!.textContent).toBe("Section");
  expect(second.querySelectorAll("li").length).toBe(1);
  first.remove();
  second.remove();
});
