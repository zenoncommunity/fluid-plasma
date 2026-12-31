/**
 * Registers `<fp-key-value-list>` and `<fp-key-value-row>` and exports the corresponding element classes.
 *
 * @module
 */

import { adoptChildren } from "../runtime/adopt.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpCopyText } from "./copy-text.ts";

FpCopyText.define();

/**
 * One term and its value. The value can link, copy, carry a footnote, be
 * unavailable or still be loading.
 *
 * Anatomy from `12.01 Key value row` in `design/fluid-plasma.figcraft`.
 */
export class FpKeyValueRow extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-key-value-row";
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "key"];
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "value",
    "href",
    "full",
    "footnote",
    "layout",
    "copy",
    "unavailable",
    "loading",
  ];

  /** The term. @property */
  label: string = "";
  /** The value shown. @property */
  value: string = "";
  /** Turns the value into a link. @property */
  href: string = "";
  /** Text to copy when `value` is shortened. @property */
  full: string = "";
  /** Note under the value. @property */
  footnote: string = "";
  /** Term beside or above the value. An `fp-key-value-list` sets it. @property */
  layout: "inline" | "stacked" = "inline";
  /** Adds a copy control. @property */
  copy: boolean = false;
  /** Says the value could not be read. @property */
  unavailable: boolean = false;
  /** Shows a placeholder for the value. @property */
  loading: boolean = false;

  #slotBox: HTMLElement | null = null;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #build(): void {
    if (!this.isConnected) return;
    const list = ensurePart(this, "dl", "row");
    const key = ensurePart(list, "dt", "key");
    const hasKeySlot =
      [...this.children].some((el) => el.getAttribute("slot") === "key") ||
      key.dataset.kind === "slot";
    if (hasKeySlot) {
      key.dataset.kind = "slot";
    } else {
      delete key.dataset.kind;
      setText(key, this.label);
    }
    const value = ensurePart(list, "dd", "value");
    setAttr(value, "aria-busy", this.loading ? "true" : null);
    const hasSlotted =
      !this.loading &&
      !this.unavailable &&
      !this.copy &&
      !this.href &&
      !this.value &&
      ([...this.childNodes].some(
        (node) =>
          (node.nodeType === Node.ELEMENT_NODE &&
            !(node as Element).hasAttribute("data-fp-part") &&
            (node as Element).getAttribute("slot") !== "key") ||
          (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== ""),
      ) ||
        Boolean(this.#slotBox?.childNodes.length) ||
        value.dataset.kind === "slot");
    const kind = this.loading
      ? "loading"
      : this.unavailable
        ? "unavailable"
        : this.copy
          ? "copy"
          : this.href
            ? "link"
            : hasSlotted
              ? "slot"
              : "text";
    if (value.dataset.kind !== kind) {
      if (this.#slotBox?.parentElement === value) this.#slotBox.remove();
      value.dataset.kind = kind;
      value.replaceChildren();
    }
    if (kind === "loading") {
      const bone = ensurePart(value, "span", "bone");
      setAttr(bone, "role", "img");
      setAttr(bone, "aria-label", "Loading");
    } else if (kind === "unavailable") {
      setText(ensurePart(value, "span", "missing"), "Unavailable");
    } else if (kind === "copy") {
      const copy = ensurePart(value, "fp-copy-text" as "span", "text");
      setAttr(copy, "value", this.full || this.value);
      setAttr(copy, "display", this.value);
      setAttr(copy, "label", `Copy ${this.label}`);
    } else if (kind === "link") {
      const link = ensurePart(value, "a", "text");
      setAttr(link, "href", this.href);
      setText(link, this.value);
    } else if (kind === "slot") {
      const slotBox = this.#slotBox ?? ensurePart(value, "div", "slot");
      this.#slotBox = slotBox;
      if (slotBox.parentElement !== value) value.prepend(slotBox);
      adoptChildren(this, (_, slot) => (slot === "key" ? key : slotBox));
    } else {
      setText(ensurePart(value, "span", "text"), this.value);
    }
    if (hasKeySlot && kind !== "slot") {
      adoptChildren(this, (_, slot) => (slot === "key" ? key : null));
    }
    if (this.footnote && kind !== "loading") {
      setText(ensurePart(value, "small", "footnote"), this.footnote);
    } else removePart(value, "footnote");
  }
}

FpKeyValueRow.define();

/**
 * A list of `fp-key-value-row` elements sharing one layout.
 *
 * Anatomy from `12.02 Key value list` in `design/fluid-plasma.figcraft`.
 *
 * @slot - `fp-key-value-row` elements.
 */
export class FpKeyValueList extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-key-value-list";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["layout"];

  /** Layout applied to every row. @property */
  layout: "inline" | "stacked" = "inline";

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    if (!this.isConnected) return;
    for (const row of this.querySelectorAll(":scope > fp-key-value-row")) {
      setAttr(row, "layout", this.layout);
    }
  }
}

FpKeyValueList.define();

/** Supported values of `FpKeyValueList.layout`. */
export type FpKeyValueLayout = FpKeyValueList["layout"];
