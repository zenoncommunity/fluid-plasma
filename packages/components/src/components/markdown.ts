/**
 * Registers `<fp-markdown>` and exports the corresponding element class.
 *
 * @module
 */

import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { renderMarkdown } from "../runtime/markdown.ts";
import { ensurePart, setAttr } from "../runtime/parts.ts";
import {
  createStreamingText,
  type StreamingTextHandle,
  type StreamingTextSpeed,
} from "../runtime/streaming-text.ts";

/** Supported markdown size values for `fp-markdown`. */
export type FpMarkdownSize = "document" | "compact";

const CARET_CYCLE_MS = 2200;

function dedent(source: string): string {
  const lines = source.replace(/^\s*\n/, "").split("\n");
  const indents = lines.filter((line) => line.trim()).map((line) => line.search(/\S/));
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((line) => line.slice(cut)).join("\n");
}

function patchText(node: Text, next: string): void {
  const current = node.data;
  if (current === next) return;
  let same = 0;
  while (same < current.length && current[same] === next[same]) same++;
  node.replaceData(same, current.length - same, next.slice(same));
}

function patchAttributes(node: Element, next: Element): void {
  if (node.attributes.length) {
    for (let i = node.attributes.length - 1; i >= 0; i--) {
      const name = node.attributes[i]!.name;
      if (!next.hasAttribute(name)) node.removeAttribute(name);
    }
  }
  for (let i = 0; i < next.attributes.length; i++) {
    const attr = next.attributes[i]!;
    setAttr(node, attr.name, attr.value);
  }
}

/** Updates `current` to match `next`, keeping every node that can stay, and ignoring `kept`. */
function patchChildren(current: Node, next: Node, kept: Node | null): void {
  if (!current.firstChild) {
    current.appendChild(next);
    return;
  }
  const hasKept = kept !== null && kept.parentNode === current;
  const old = hasKept
    ? [...current.childNodes].filter((node) => node !== kept)
    : [...current.childNodes];
  const fresh = [...next.childNodes];
  for (let index = 0; index < fresh.length; index++) {
    const node = fresh[index]!;
    const have = old[index];
    if (!have) {
      current.insertBefore(node, hasKept ? kept : null);
    } else if (have.nodeName !== node.nodeName) {
      current.replaceChild(node, have);
    } else if (have instanceof Text) {
      patchText(have, node.textContent ?? "");
    } else if (have instanceof Element) {
      patchAttributes(have, node as Element);
      patchChildren(have, node, kept);
    }
  }
  for (let i = fresh.length; i < old.length; i++) current.removeChild(old[i]!);
}

function findLastCaretTarget(root: Element): Element | null {
  for (let child = root.lastElementChild; child; child = child.previousElementSibling) {
    const deeper = findLastCaretTarget(child);
    if (deeper) return deeper;
    const tag = child.localName;
    if (
      tag === "p" ||
      tag === "li" ||
      tag === "h1" ||
      tag === "h2" ||
      tag === "h3" ||
      tag === "h4" ||
      tag === "h5" ||
      tag === "h6" ||
      (tag === "code" && root.localName === "pre")
    ) {
      return child;
    }
  }
  return null;
}

function normalizeSpeed(value: string): StreamingTextSpeed {
  if (value === "natural" || value === "fast" || value === "instant") return value;
  return "instant";
}

/**
 * Renders Markdown as headings, lists, quotes, links and code.
 *
 * Set `value` for anything a person or a model wrote. The text is turned into
 * DOM nodes one by one, never parsed as HTML, so tags and event handlers show
 * as plain characters, and links keep only web, mail and relative addresses.
 * Images become links. Markdown written inside the element is read once.
 *
 * Anatomy from `11.03 Markdown` in `design/fluid-plasma.figcraft`.
 */
export class FpMarkdown extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-markdown";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    { name: "value", reflect: false },
    "size",
    "streaming",
    "speed",
  ];

  /** Markdown source. @property */
  value: string = "";
  /** Reading size. @property */
  size: FpMarkdownSize = "document";
  /** Shows a caret while the text is still arriving. @property */
  streaming: boolean = false;
  /** Optional reveal pace while streaming (`instant`, `fast`, or `natural`). @property */
  speed: StreamingTextSpeed = "instant";

  #authored: string | null = null;
  #paintedSource: string | null = null;
  #paintedStreaming = false;
  #streamer: StreamingTextHandle | null = null;
  #revealed = 0;
  #caret: HTMLElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.#authored ??= dedent(
      [...this.childNodes]
        .filter((node) => !(node instanceof Element && node.hasAttribute("data-fp-part")))
        .map((node) => node.textContent ?? "")
        .join(""),
    );
    super.connectedCallback();
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    if (this.#streamer) this.#revealed = this.#streamer.text.length;
    this.#streamer?.dispose();
    this.#streamer = null;
    super.disconnectedCallback();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #ensureStreamer(): StreamingTextHandle {
    if (!this.#streamer) {
      this.#streamer = createStreamingText({
        speed: normalizeSpeed(this.speed),
        element: this,
        revealed: this.#revealed,
        onUpdate: (text) => this.#paint(text),
      });
    }
    return this.#streamer;
  }

  #sync(): void {
    if (!this.isConnected) return;
    const source = this.value || (this.#authored ?? "");
    const speed = normalizeSpeed(this.speed);
    setAttr(this, "aria-busy", this.streaming ? "true" : null);
    if (!this.streaming || speed === "instant") {
      if (this.#streamer) {
        this.#streamer.dispose();
        this.#streamer = null;
      }
      this.#revealed = source.length;
      this.#paint(source);
      return;
    }
    const streamer = this.#ensureStreamer();
    streamer.setSpeed(speed);
    this.#paint(streamer.update(source, true));
  }

  #paint(source: string): void {
    if (!this.isConnected) return;
    const body = ensurePart(this, "div", "body");
    if (this.childNodes.length > 1) this.replaceChildren(body);
    if (
      source === this.#paintedSource &&
      this.streaming === this.#paintedStreaming &&
      body.hasChildNodes()
    ) {
      return;
    }
    this.#paintedSource = source;
    this.#paintedStreaming = this.streaming;
    if (!this.streaming) this.#caret?.remove();
    patchChildren(body, renderMarkdown(source), this.#caret);
    if (this.streaming) this.#placeCaret(body);
  }

  #placeCaret(body: HTMLElement): void {
    const target = findLastCaretTarget(body) ?? body;
    if (!this.#caret) {
      this.#caret = document.createElement("span");
      this.#caret.setAttribute("data-fp-part", "caret");
      this.#caret.setAttribute("aria-hidden", "true");
    }
    if (this.#caret.parentNode === target && target.lastChild === this.#caret) return;
    this.#caret.style.animationDelay = `-${Math.round(performance.now() % CARET_CYCLE_MS)}ms`;
    target.append(this.#caret);
  }
}

FpMarkdown.define();
