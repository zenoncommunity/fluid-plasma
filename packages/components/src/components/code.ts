/**
 * Registers `<fp-code>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconCheckCircle } from "@znn/fp-icons/icons/check-circle.ts";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconCopy } from "@znn/fp-icons/icons/copy.ts";
import { iconWarningCircle } from "@znn/fp-icons/icons/warning-circle.ts";
import { iconWarning } from "@znn/fp-icons/icons/warning.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { paintHighlights } from "../runtime/highlight.ts";
import { mountDropPopover, type DropPopoverHandle } from "../runtime/motion/drop-popover.ts";
import { getMotionSpeed, prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { ensureGlyph, ensurePart, setText } from "../runtime/parts.ts";

FpIcon.provide([iconCheck, iconCheckCircle, iconCopy, iconWarning, iconWarningCircle]);

const indentOf = (line: string): number => line.match(/^[ \t]*/)![0].length;

/**
 * Strips the common leading indentation from `source`, without touching its
 * first line. Elena captures light-DOM text through `String.trim()`, which
 * already eats the first line's original indentation when the element is
 * authored indented in HTML (the normal way to write markup); every other
 * line keeps what it was written with. Dedenting from line two onward
 * reconstructs the intended shape in both that case and the flush
 * (already-dedented) case.
 */
function dedent(source: string): string {
  const lines = source.replace(/\s+$/, "").split("\n");
  const [first, ...rest] = lines;
  if (rest.length === 0) return first ?? "";
  const indents = rest.filter((line) => line.trim()).map(indentOf);
  const cut = indents.length ? Math.min(...indents) : 0;
  return [first, ...rest.map((line) => line.slice(Math.min(cut, indentOf(line))))].join("\n");
}

let sequence = 0;

/**
 * A block or inline piece of code with syntax highlighting.
 *
 * Put the code inside the element as text, written flush left the way you
 * would inside a `<pre>`. Highlighting paints with the CSS Custom Highlight
 * API, so the code stays one plain text node: it can be selected, copied
 * and read by assistive technology exactly as written. Setting `text`
 * re-highlights on the next frame, which suits live editing and typing
 * animations. Browsers without the API show plain, unstyled code.
 *
 * Highlighting itself — loading Prism and painting ranges — is deferred
 * until the element is visible (an `IntersectionObserver`, not a scroll
 * listener), so an instance sitting inside a closed "Show code" panel
 * costs nothing until it opens.
 *
 * Blocks are an ink squircle with a curved top light; inline code sits on a
 * page tint. Look from `11.05 Code` in `design/fluid-plasma.figcraft`;
 * anatomy follows Carbon's code snippet.
 *
 * @event code-copy - Fired after the code is copied to the clipboard.
 */
export class FpCode extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-code";
  /** Selector for the inner control managed by Elena. */
  static override element: string = "code";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "language",
    "type",
    "numbered",
    "wrap",
    "nocopy",
    "rows",
    "expanded",
  ];

  /** Grammar: html, css, js, ts, sh or json. Anything else stays plain. @property */
  language: string = "html";
  /** `multi` for blocks, `single` for one scrolling line, `inline` inside text. @property */
  type: "multi" | "single" | "inline" = "multi";
  /** Shows line numbers. @property */
  numbered: boolean = false;
  /** Wraps long lines instead of scrolling. @property */
  wrap: boolean = false;
  /** Hides the copy button. @property */
  nocopy: boolean = false;
  /** Rows shown before "Show more" on multi-line code. 0 shows everything. @property */
  rows: number = 15;
  /** Shows every row of collapsed code. @property */
  expanded: boolean = false;

  #erase: (() => void) | null = null;
  /**
   * Watches for the element becoming visible. Highlighting loads Prism and a
   * grammar over the network, and most instances sit inside a closed "Show
   * code" panel, so the load is deferred until shown — opening a `<details>`
   * counts, since its content only then gets a rendered size to intersect.
   */
  #observer: IntersectionObserver | null = null;
  #visible = false;
  #frame = 0;
  #copiedTimer = 0;
  #run = 0;
  #id = `fp-code-${++sequence}`;
  #popover: DropPopoverHandle | null = null;
  #popoverTrigger: HTMLElement | null = null;
  #heldCanvas: HTMLElement | null = null;
  #heldStatus: HTMLElement | null = null;
  #expandedSeen: boolean | null = null;
  #heightBefore = 0;
  #slide: Animation | null = null;
  #cachedRaw: string | null = null;
  #cachedCode = "";
  #cachedLines = 1;
  #paintedNode: Text | null = null;
  #paintedText = "";
  #paintedLanguage = "";

  #syncCache(): void {
    const raw = this.text;
    if (raw === this.#cachedRaw) return;
    this.#cachedRaw = raw;
    const code = dedent(raw);
    this.#cachedCode = code;
    let lines = 1;
    for (let i = 0; i < code.length; i++) {
      if (code.charCodeAt(i) === 10) lines++;
    }
    this.#cachedLines = lines;
  }

  /** The code without leading indentation. Same as `text`. */
  get code(): string {
    this.#syncCache();
    return this.#cachedCode;
  }

  /** Replaces the source text displayed by the code block. */
  set code(value: string) {
    this.text = value;
  }

  #observeVisibility(): void {
    if (this.#visible || this.#observer || this.type === "inline") return;
    this.#observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      this.#visible = true;
      this.#observer?.disconnect();
      this.#observer = null;
      this.#schedulePaint();
    });
    this.#observer.observe(this);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observeVisibility();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#visible = false;
    ++this.#run;
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    clearTimeout(this.#copiedTimer);
    this.#copiedTimer = 0;
    this.#slide?.cancel();
    this.#slide = null;
    this.removeAttribute("data-copied");
    this.removeAttribute("data-failed");
    this.querySelector(":scope > .status")?.replaceChildren();
    this.#dropPopover();
    this.#erase?.();
    this.#erase = null;
    this.#paintedNode = null;
    this.#paintedText = "";
    this.#paintedLanguage = "";
  }

  #dropPopover(): void {
    this.#popover?.dispose();
    this.#popover = null;
    this.#popoverTrigger = null;
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    this.#syncCache();
    const code = this.#cachedCode;
    if (this.type === "inline") {
      return html`<code id="${this.#id}">${code}</code>`;
    }
    const lineCount = this.#cachedLines;
    const collapsible = this.type === "multi" && this.rows > 0 && lineCount > this.rows;
    const numbers = this.numbered
      ? Array.from({ length: lineCount }, (_, i) => i + 1).join("\n")
      : "";
    return html`
      <span class="frame">
        ${this.numbered ? html`<span class="gutter" aria-hidden="true">${numbers}</span>` : nothing}
        <pre
          class="scroller"
          tabindex="0"
          style="--_rows: ${this.rows}"
          ${this.language ? html`data-language="${this.language}"` : nothing}
        ><code id="${this.#id}">${code}</code></pre>
      </span>
      ${
        this.nocopy
          ? nothing
          : html`<button type="button" class="copy" aria-label="Copy code">
              <fp-icon name="copy"></fp-icon>
              <fp-icon name="check"></fp-icon>
              <fp-icon name="warning"></fp-icon>
            </button>`
      }
      ${
        collapsible
          ? html`<button
              type="button"
              class="more"
              aria-controls="${this.#id}"
              aria-expanded="${this.expanded}"
            >
              ${this.expanded ? "Show less" : `Show ${lineCount - this.rows} more lines`}
            </button>`
          : nothing
      }
      <span class="status" role="status"></span>
    `;
  }

  /** Prepares component state before Elena updates the DOM. */
  override willUpdate(): void {
    const shouldMeasure =
      this.#expandedSeen !== null &&
      this.#expandedSeen !== this.expanded &&
      !prefersReducedMotion();
    this.#heightBefore = shouldMeasure
      ? (this.querySelector(".frame")?.getBoundingClientRect().height ?? 0)
      : 0;
    if (!this.#popover) return;
    this.#heldCanvas = this.querySelector<HTMLElement>(":scope > canvas");
    this.#heldStatus = this.querySelector<HTMLElement>(":scope > .status");
    this.#heldCanvas?.remove();
    this.#heldStatus?.remove();
  }

  #restorePopover(): void {
    const status = this.#heldStatus;
    if (!status) return;
    this.#heldStatus = null;
    const fresh = this.querySelector(":scope > .status");
    if (fresh) fresh.replaceWith(status);
    else this.append(status);
    if (this.#heldCanvas) this.prepend(this.#heldCanvas);
    this.#heldCanvas = null;
    if (!this.#popoverTrigger?.isConnected) this.#dropPopover();
    else this.#popover?.place();
  }

  #animateRows(): void {
    const changed = this.#expandedSeen !== null && this.#expandedSeen !== this.expanded;
    this.#expandedSeen = this.expanded;
    if (!changed) return;
    this.#slide?.cancel();
    const frame = this.querySelector<HTMLElement>(".frame");
    const from = this.#heightBefore;
    if (!frame || !from || prefersReducedMotion()) return;
    const to = frame.getBoundingClientRect().height;
    this.#slide = frame.animate([{ maxBlockSize: `${from}px` }, { maxBlockSize: `${to}px` }], {
      duration: 240 / getMotionSpeed(),
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    });
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#restorePopover();
    if (this.type === "inline") {
      this.#observer?.disconnect();
      this.#observer = null;
      this.toggleAttribute("collapsed", false);
      this.#erase?.();
      this.#erase = null;
      this.#paintedNode = null;
      this.#paintedText = "";
      this.#paintedLanguage = "";
      this.#expandedSeen = this.expanded;
      return;
    }
    this.#syncCache();
    const collapsible = this.type === "multi" && this.rows > 0 && this.#cachedLines > this.rows;
    this.toggleAttribute("collapsed", collapsible && !this.expanded);
    this.#animateRows();
    this.#observeVisibility();
    if (this.#visible) this.#schedulePaint();
  }

  #schedulePaint(): void {
    if (this.type === "inline") return;
    cancelAnimationFrame(this.#frame);
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      void this.#paint();
    });
  }

  async #paint(): Promise<void> {
    if (this.type === "inline") return;
    const node = this.element?.firstChild;
    if (
      node instanceof Text &&
      node === this.#paintedNode &&
      node.data === this.#paintedText &&
      this.language === this.#paintedLanguage &&
      this.#erase
    ) {
      return;
    }
    const run = ++this.#run;
    this.#erase?.();
    this.#erase = null;
    this.#paintedNode = null;
    this.#paintedText = "";
    this.#paintedLanguage = "";
    if (!(node instanceof Text)) return;
    const text = node.data;
    const language = this.language;
    const erase = await paintHighlights(node, language);
    if (run === this.#run && this.isConnected && this.element?.firstChild === node) {
      this.#erase = erase;
      if (erase) {
        this.#paintedNode = node;
        this.#paintedText = text;
        this.#paintedLanguage = language;
      }
    } else {
      erase?.();
    }
  }

  #onClick = async (event: Event): Promise<void> => {
    const target = event.target as Element;
    if (target.closest("button.more")) {
      this.expanded = !this.expanded;
      return;
    }
    if (!target.closest("button.copy")) return;
    try {
      await navigator.clipboard.writeText(this.code);
    } catch {
      if (!this.isConnected) return;
      this.#flash("data-failed", "Couldn't copy");
      return;
    }
    if (!this.isConnected) return;
    this.#flash("data-copied", "Copied");
    this.dispatchEvent(new Event("code-copy", { bubbles: true }));
  };

  #flash(attribute: "data-copied" | "data-failed", message: string): void {
    const status = this.querySelector<HTMLElement>(".status");
    const button = this.querySelector<HTMLElement>("button.copy");
    this.removeAttribute("data-copied");
    this.removeAttribute("data-failed");
    this.toggleAttribute(attribute, true);
    if (status && button) {
      ensureGlyph(
        status,
        "note-glyph",
        attribute === "data-failed" ? "warning-circle" : "check-circle",
      );
      setText(ensurePart(status, "span", "note-text"), message);
      if (!this.#popover || this.#popoverTrigger !== button) {
        this.#dropPopover();
        this.#popoverTrigger = button;
        this.#popover = mountDropPopover(button, status, {
          container: this,
          variant: "fall",
          corner: 16,
          loop: true,
          wire: false,
          describing: true,
        });
      }
      this.#popover.open();
    } else if (status) {
      status.textContent = message;
    }
    clearTimeout(this.#copiedTimer);
    this.#copiedTimer = window.setTimeout(() => {
      this.removeAttribute(attribute);
      this.#popover?.close();
      if (status) status.replaceChildren();
    }, 1500);
  }
}

FpCode.define();
