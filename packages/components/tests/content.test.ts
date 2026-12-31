import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpAvatarGroup } from "../src/components/avatar-group.ts";
import { FpBlockquote } from "../src/components/blockquote.ts";
import { FpCitation } from "../src/components/citation.ts";
import { FpCodeDiff } from "../src/components/code-diff.ts";
import { FpKbd } from "../src/components/kbd.ts";
import { FpMarkdown } from "../src/components/markdown.ts";
import { FpThumbnail } from "../src/components/thumbnail.ts";
import { safeUrl } from "../src/runtime/markdown.ts";

FpAvatarGroup.define();
FpBlockquote.define();
FpCitation.define();
FpCodeDiff.define();
FpKbd.define();
FpMarkdown.define();
FpThumbnail.define();

const part = <T extends Element = HTMLElement>(el: Element, name: string): T =>
  el.querySelector<T>(`[data-fp-part="${name}"]`)!;
const parts = (el: Element, name: string): HTMLElement[] => [
  ...el.querySelectorAll<HTMLElement>(`[data-fp-part="${name}"]`),
];

declare global {
  interface Window {
    pwned?: boolean;
  }
}

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  delete window.pwned;
  await moving();
});

test("markdown renders headings, lists, code, quotes and links", async () => {
  const el = await mount<FpMarkdown>(`<fp-markdown></fp-markdown>`);
  el.value = [
    "# Run a node",
    "",
    "A node keeps **your own** copy of the `ledger`.",
    "",
    "1. Download",
    "2. Start",
    "   - with websockets",
    "",
    "```sh",
    "./znnd --ws",
    "```",
    "",
    "> Sync can take a while.",
    "",
    "[Guide](https://zenon.org/guide) and snake_case_name",
  ].join("\n");
  await tick();
  expect(el.querySelector("h1")!.textContent).toBe("Run a node");
  expect(el.querySelector("strong")!.textContent).toBe("your own");
  expect(el.querySelectorAll("ol > li")).toHaveLength(2);
  expect(el.querySelector("ol li ul li")!.textContent).toBe("with websockets");
  expect(el.querySelector("pre code")!.textContent).toBe("./znnd --ws");
  expect(el.querySelector("blockquote p")!.textContent).toBe("Sync can take a while.");
  expect(el.querySelector("a")!.getAttribute("href")).toBe("https://zenon.org/guide");
  expect(el.textContent).toContain("snake_case_name");
  expect(el.querySelector("em")).toBeNull();
});

test("markdown cannot be made to run or inject anything", async () => {
  const el = await mount<FpMarkdown>(`<fp-markdown></fp-markdown>`);
  el.value = [
    `<img src=x onerror="window.pwned=true">`,
    `<script>window.pwned=true</script>`,
    `[a](javascript:window.pwned=true)`,
    `[b](JaVaScRiPt:window.pwned=true)`,
    "[c](java\tscript:alert(1))",
    `[d](data:text/html,<script>alert(1)</script>)`,
    `[e](vbscript:x)`,
    `![f](javascript:alert(1))`,
    `[g](https://ok.example/"onmouseover="window.pwned=true)`,
    `<javascript:alert(1)>`,
  ].join("\n\n");
  await tick();
  expect(window.pwned).toBeUndefined();
  expect(el.querySelector("img, script, iframe, object, embed, style, svg")).toBeNull();
  for (const node of el.querySelectorAll("*")) {
    expect([...node.attributes].filter((a) => a.name.startsWith("on"))).toEqual([]);
  }
  for (const anchor of el.querySelectorAll("a")) {
    expect(["http:", "https:", "mailto:"]).toContain(anchor.protocol);
  }
  expect(el.textContent).toContain(`<img src=x onerror="window.pwned=true">`);
  expect(safeUrl(" javascript:alert(1)")).toBeNull();
  expect(safeUrl("java\nscript:alert(1)")).toBeNull();
  expect(safeUrl("/docs#a")).toBe("/docs#a");
  expect(safeUrl("mailto:a@b.co")).toBe("mailto:a@b.co");
});

test("markdown survives deep nesting and shows a caret while streaming", async () => {
  const el = await mount<FpMarkdown>(`<fp-markdown streaming>Start it with</fp-markdown>`);
  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(part(el, "caret").parentElement!.localName).toBe("p");
  expect(getComputedStyle(part(el, "caret")).animationName).toBe("none");
  el.streaming = false;
  el.value = `${">".repeat(200)} deep`;
  await tick();
  expect(el.hasAttribute("aria-busy")).toBe(false);
  expect(part(el, "caret")).toBeNull();
  expect(el.textContent).toContain("deep");
});

test("blockquote keeps the words and names its source", async () => {
  const el = await mount<FpBlockquote>(
    `<fp-blockquote source="Zenon whitepaper" href="https://zenon.org">Every account keeps its own chain.</fp-blockquote>`,
  );
  expect(el.querySelector("blockquote")!.textContent).toBe("Every account keeps its own chain.");
  expect(el.querySelector("figcaption a")!.getAttribute("href")).toBe("https://zenon.org");
  el.href = "javascript:alert(1)";
  await tick();
  expect(el.querySelector("figcaption a")).toBeNull();
  expect(el.querySelector("figcaption")!.textContent).toBe("Zenon whitepaper");
  el.source = "";
  await tick();
  expect(el.querySelector("figcaption")).toBeNull();
});

test("code diff counts, folds, splits and opens folded lines from the keyboard", async () => {
  const el = await mount<FpCodeDiff>(`<fp-code-diff file="node.config"></fp-code-diff>`);
  const keep = Array.from({ length: 24 }, (_, i) => `key${i} = 1`);
  el.context = 0;
  el.original = [...keep, "port = 35997"].join("\n");
  el.modified = [...keep, "port = 35995", "ws = true"].join("\n");
  await tick();
  expect(part(el, "added").textContent).toBe("+2");
  expect(part(el, "removed").textContent).toBe("-1");
  const fold = part<HTMLButtonElement>(el, "fold");
  expect(fold.textContent).toBe("Show 24 unchanged lines");
  expect(parts(el, "line").map((line) => line.dataset.kind)).toEqual(["remove", "add", "add"]);
  expect(part(parts(el, "line")[0]!, "word").textContent).toBe("Removed: ");

  el.view = "split";
  await tick();
  expect(parts(el, "old")[0]!.children).toHaveLength(2);
  expect([...parts(el, "old")[0]!.children].map((n) => (n as HTMLElement).dataset.kind)).toEqual([
    "remove",
    "empty",
  ]);

  const opened = vi.fn();
  el.addEventListener("expand", (event) => opened((event as CustomEvent).detail.count));
  part<HTMLButtonElement>(el, "fold").focus();
  await userEvent.keyboard("[Enter]");
  expect(opened).toHaveBeenCalledWith(24);
  expect(part(el, "fold")).toBeNull();
  expect(document.activeElement).toBe(part(el, "body"));

  el.loading = true;
  await tick();
  expect(part(el, "body").getAttribute("aria-busy")).toBe("true");
  expect(parts(el, "line")).toHaveLength(0);
});

test("kbd shows a key, a chord and a sequence", async () => {
  const el = await mount<FpKbd>(`<fp-kbd>Esc</fp-kbd>`);
  expect(parts(el, "key").map((n) => n.textContent)).toEqual(["Esc"]);
  el.keys = "G then W";
  await tick();
  expect(parts(el, "key").map((n) => n.textContent)).toEqual(["G", "W"]);
  expect(part(el, "then").textContent).toBe("then");
  el.surface = "ink";
  await tick();
  expect(el.querySelectorAll("kbd kbd")).toHaveLength(2);
});

test("citation names its marker, opens on keyboard focus and closes on Escape", async () => {
  const el = await mount<FpCitation>(
    `<fp-citation number="1" heading="Momentum 9,120,441" origin="explorer.zenon.org"></fp-citation>`,
  );
  const marker = part<HTMLButtonElement>(el, "marker");
  expect(marker.getAttribute("aria-label")).toBe("Source 1: Momentum 9,120,441");
  expect(marker.getAttribute("aria-expanded")).toBe("false");
  await userEvent.tab();
  expect(document.activeElement).toBe(marker);
  expect(el.open).toBe(true);
  expect(part(el, "panel").textContent).toContain("explorer.zenon.org");
  expect(part(el, "close")).toBeNull();
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
  marker.click();
  expect(el.open).toBe(true);
  el.source = "Explorer";
  el.href = "javascript:alert(1)";
  await tick();
  expect(marker.textContent).toBe("Explorer");
  expect(part(el, "origin").localName).toBe("span");
  el.remove();
  expect(document.querySelector(":popover-open")).toBeNull();
});

test("avatar group folds the rest into a count", async () => {
  const el = await mount<FpAvatarGroup>(`<fp-avatar-group label="Signers">
    <fp-avatar label="Alex Kim"></fp-avatar><fp-avatar label="Mo Reyes"></fp-avatar>
    <fp-avatar label="Jo Stone"></fp-avatar><fp-avatar label="Lee Fox"></fp-avatar>
  </fp-avatar-group>`);
  const shown = () => [...el.querySelectorAll("fp-avatar:not([hidden])")];
  expect(el.getAttribute("role")).toBe("group");
  expect(el.getAttribute("aria-label")).toBe("Signers");
  expect(shown()).toHaveLength(3);
  expect(part(el, "count").textContent).toBe("+1");
  expect(part(el, "count").getAttribute("aria-label")).toBe("1 more");
  el.total = 7;
  el.size = "l";
  await tick();
  expect(part(el, "count").textContent).toBe("+4");
  expect(shown()[0]!.getAttribute("size")).toBe("l");
  el.max = 8;
  el.total = 0;
  await tick();
  expect(part(el, "count")).toBeNull();
  expect(shown()).toHaveLength(4);
});

test("thumbnail opens, removes, loads and reports a missing picture", async () => {
  const el = await mount<FpThumbnail>(`<fp-thumbnail label="wallet.png" removable></fp-thumbnail>`);
  const opened = vi.fn();
  el.addEventListener("open", opened);
  await userEvent.tab();
  expect(document.activeElement).toBe(part(el, "open"));
  await userEvent.keyboard("[Enter]");
  expect(opened).toHaveBeenCalledOnce();
  expect(part(el, "remove").getAttribute("aria-label")).toBe("Remove wallet.png");

  el.src = "data:image/png;base64,broken";
  await until(() => el.dataset.state === "error");
  expect(part(el, "open").getAttribute("aria-label")).toBe("wallet.png, preview unavailable");
  expect(part(el, "missing").getAttribute("name")).toBe("image");

  el.loading = true;
  await tick();
  expect(part(el, "open")).toBeNull();
  expect(part(el, "bone").getAttribute("aria-busy")).toBe("true");
  el.loading = false;
  await tick();

  const hold = (event: Event) => event.preventDefault();
  el.addEventListener("remove", hold);
  part<HTMLButtonElement>(el, "remove").click();
  expect(el.isConnected).toBe(true);
  el.removeEventListener("remove", hold);
  part<HTMLButtonElement>(el, "remove").click();
  expect(el.isConnected).toBe(false);
});

test("content elements stop watching once removed", async () => {
  const el = await mount<FpAvatarGroup>(
    `<fp-avatar-group><fp-avatar label="Alex Kim"></fp-avatar></fp-avatar-group>`,
  );
  const quote = document.createElement("fp-blockquote") as FpBlockquote;
  el.after(quote);
  await tick();
  el.remove();
  quote.remove();
  el.append(document.createElement("fp-avatar"));
  quote.append("late");
  await tick();
  expect(el.querySelector("fp-avatar:last-child")!.hasAttribute("size")).toBe(false);
  expect(quote.querySelector("blockquote")!.textContent).toBe("");
});
