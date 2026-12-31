/**
 * Registers `<fp-empty>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCube } from "@znn/fp-icons/icons/cube.ts";
import { FpBase } from "../runtime/fp-base.ts";
import {
  adoptSlot,
  ensureGlyph,
  ensurePart,
  orderParts,
  removePart,
  setAttr,
  setText,
} from "../runtime/parts.ts";
import { FpCopyText } from "./copy-text.ts";

FpIcon.provide([iconCube]);

FpCopyText.define();

/**
 * Explains why a region has nothing in it and offers the next step: a button in
 * `slot="action"`, or a `command` to copy. Size `s` shows the heading only.
 *
 * Anatomy from `09.05 Empty` in `design/fluid-plasma.figcraft`.
 *
 * @slot action - One button, such as `<fp-button size="s">`.
 */
export class FpEmpty extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-empty";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["size", "icon", "heading", "description", "command"];

  /** Room the region has. @property */
  size: "s" | "m" | "l" = "m";
  /** Glyph name. Use `magnifying-glass` for a search with no results. @property */
  icon: string = "cube";
  /** What is missing. @property */
  heading: string = "";
  /** How to get something here. @property */
  description: string = "";
  /** A command that produces the first item, shown with a copy control. @property */
  command: string = "";

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver(() => this.#build());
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
    this.#build();
  }

  #build(): void {
    if (!this.isConnected) return;
    const glyph = ensureGlyph(this, "glyph", this.icon);
    setAttr(glyph, "aria-hidden", "true");
    setText(ensurePart(this, "span", "heading"), this.heading);
    const small = this.size === "s";
    if (this.description && !small) {
      setText(ensurePart(this, "span", "description"), this.description);
    } else removePart(this, "description");
    if (this.command && !small) {
      const command = ensurePart(this, "span", "command");
      let copy = command.querySelector("fp-copy-text");
      if (!copy) {
        copy = document.createElement("fp-copy-text");
        copy.setAttribute("value", this.command);
        command.append(copy);
      }
      setAttr(copy, "value", this.command);
    } else removePart(this, "command");
    adoptSlot(this, this, "action");
    orderParts(this, ["glyph", "heading", "description", "command", "action"]);
    this.#observer?.takeRecords();
  }
}

FpEmpty.define();

/** Supported values of `FpEmpty.size`. */
export type FpEmptySize = FpEmpty["size"];
