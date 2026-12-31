/**
 * Registers `<fp-code-diff>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretDown } from "@znn/fp-icons/icons/caret-down.ts";
import { diffLines, foldDiff, pairDiff, type DiffLine } from "../runtime/diff.ts";
import { emit } from "../runtime/events.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconCaretDown]);

/** Arrangement of additions and deletions. */
export type FpCodeDiffView = "unified" | "split";

const SIGNS = { same: " ", add: "+", remove: "-" } as const;
const WORDS = { same: "Unchanged", add: "Added", remove: "Removed" } as const;

function span(part: string, text = ""): HTMLSpanElement {
  const node = document.createElement("span");
  node.setAttribute("data-fp-part", part);
  node.textContent = text;
  return node;
}

function row(line: DiffLine | null, side?: "before" | "after"): HTMLElement {
  const node = document.createElement("div");
  node.setAttribute("data-fp-part", "line");
  node.dataset.kind = line?.kind ?? "empty";
  if (!line) {
    node.setAttribute("aria-hidden", "true");
    return node;
  }
  const number =
    side === "before" ? line.before : side === "after" ? line.after : (line.after ?? line.before);
  const sign = span("sign", SIGNS[line.kind]);
  sign.setAttribute("aria-hidden", "true");
  node.append(
    span("number", String(number)),
    sign,
    span("word", line.kind === "same" ? "" : `${WORDS[line.kind]}: `),
    span("code", line.text),
  );
  return node;
}

/**
 * The difference between two versions of a text, line by line. Added and removed
 * lines carry a sign as well as a colour. Long unchanged runs fold away.
 *
 * Anatomy from `11.06 Code diff` in `design/fluid-plasma.figcraft`.
 *
 * @event expand - Fired when folded lines are shown. `detail.count`.
 */
export class FpCodeDiff extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-code-diff";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "file",
    { name: "original", reflect: false },
    { name: "modified", reflect: false },
    "view",
    "context",
    "loading",
  ];

  /** File name in the header. @property */
  file: string = "";
  /** The old text. @property */
  original: string = "";
  /** The new text. @property */
  modified: string = "";
  /** One column, or old and new side by side. @property */
  view: FpCodeDiffView = "unified";
  /** Unchanged lines kept around each change. @property */
  context: number = 3;
  /** Shows placeholder lines. @property */
  loading: boolean = false;

  #opened = new Set<number>();
  #openedVersion = 0;
  #paintedOpenedVersion = -1;
  #rendered = false;
  #lastFile = "";
  #lastOriginal = "";
  #lastModified = "";
  #lastView: FpCodeDiffView = "unified";
  #lastContext = 3;
  #lastLoading = false;
  #lines: DiffLine[] = [];
  #added = 0;
  #removed = 0;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#rendered = false;
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#rendered = false;
    this.#lines = [];
    this.#lastOriginal = "";
    this.#lastModified = "";
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const textChanged =
      !this.#rendered ||
      this.original !== this.#lastOriginal ||
      this.modified !== this.#lastModified;
    const bodyChanged =
      textChanged ||
      this.view !== this.#lastView ||
      this.context !== this.#lastContext ||
      this.loading !== this.#lastLoading ||
      this.#openedVersion !== this.#paintedOpenedVersion;
    const fileChanged = !this.#rendered || this.file !== this.#lastFile;
    if (!bodyChanged && !fileChanged) return;

    if (!bodyChanged) {
      const head = ensurePart(this, "div", "head");
      setText(ensurePart(head, "span", "file"), this.file);
      const body = ensurePart(this, "div", "body");
      setAttr(body, "aria-label", this.file ? `Changes to ${this.file}` : "Changes");
      this.#lastFile = this.file;
      return;
    }

    if (textChanged) {
      if (this.#rendered) {
        this.#opened.clear();
        this.#openedVersion += 1;
      }
      this.#lines = diffLines(this.original, this.modified);
      let added = 0;
      let removed = 0;
      for (const line of this.#lines) {
        if (line.kind === "add") added += 1;
        else if (line.kind === "remove") removed += 1;
      }
      this.#added = added;
      this.#removed = removed;
      this.#lastOriginal = this.original;
      this.#lastModified = this.modified;
    }

    this.#rendered = true;
    this.#lastFile = this.file;
    this.#lastView = this.view;
    this.#lastContext = this.context;
    this.#lastLoading = this.loading;
    this.#paintedOpenedVersion = this.#openedVersion;

    const head = ensurePart(this, "div", "head");
    setText(ensurePart(head, "span", "file"), this.file);
    const plus = ensurePart(head, "span", "added");
    setText(plus, `+${this.#added}`);
    setAttr(plus, "aria-label", `${this.#added} added`);
    setAttr(plus, "role", "img");
    const minus = ensurePart(head, "span", "removed");
    setText(minus, `-${this.#removed}`);
    setAttr(minus, "aria-label", `${this.#removed} removed`);
    setAttr(minus, "role", "img");

    const body = ensurePart(this, "div", "body");
    body.tabIndex = 0;
    setAttr(body, "role", "region");
    setAttr(body, "aria-label", this.file ? `Changes to ${this.file}` : "Changes");
    setAttr(body, "aria-busy", this.loading ? "true" : null);

    if (this.loading) {
      body.replaceChildren(...["first", "second", "third", "fourth"].map((name) => span(name)));
      return;
    }

    const content = document.createDocumentFragment();
    const context = Number.isFinite(this.context) ? Math.max(0, this.context) : 3;
    for (const chunk of foldDiff(this.#lines, context, this.#opened)) {
      if (chunk.fold !== undefined) {
        const more = document.createElement("button");
        more.type = "button";
        more.setAttribute("data-fp-part", "fold");
        more.dataset.fold = String(chunk.fold);
        more.dataset.count = String(chunk.lines.length);
        ensureGlyph(more, "glyph", "caret-down");
        more.append(
          `Show ${chunk.lines.length} unchanged ${chunk.lines.length === 1 ? "line" : "lines"}`,
        );
        content.append(more);
      } else if (this.view === "split") {
        const sides = document.createElement("div");
        sides.setAttribute("data-fp-part", "sides");
        const left = sides.appendChild(document.createElement("div"));
        left.setAttribute("data-fp-part", "old");
        left.tabIndex = 0;
        left.setAttribute("role", "region");
        left.setAttribute("aria-label", "Original");
        const right = sides.appendChild(document.createElement("div"));
        right.setAttribute("data-fp-part", "new");
        right.tabIndex = 0;
        right.setAttribute("role", "region");
        right.setAttribute("aria-label", "Modified");
        for (const [old, next] of pairDiff(chunk.lines)) {
          left.append(row(old, "before"));
          right.append(row(next, "after"));
        }
        content.append(sides);
      } else {
        content.append(...chunk.lines.map((line) => row(line)));
      }
    }
    body.replaceChildren(content);
    removePart(this, "status");
  }

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLElement>('[data-fp-part="fold"]');
    if (!button || !this.contains(button)) return;
    this.#opened.add(Number(button.dataset.fold));
    this.#openedVersion += 1;
    this.#sync();
    this.querySelector<HTMLElement>(':scope > [data-fp-part="body"]')?.focus();
    emit(this, "expand", { detail: { count: Number(button.dataset.count) } });
  };
}

FpCodeDiff.define();
