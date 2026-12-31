/**
 * Registers `<fp-copy-text>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCheckCircle } from "@znn/fp-icons/icons/check-circle.ts";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconCopy } from "@znn/fp-icons/icons/copy.ts";
import { iconWarningCircle } from "@znn/fp-icons/icons/warning-circle.ts";
import { iconWarning } from "@znn/fp-icons/icons/warning.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { mountDropPopover, type DropPopoverHandle } from "../runtime/motion/drop-popover.ts";
import { ensureGlyph, ensurePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconCheck, iconCheckCircle, iconCopy, iconWarning, iconWarningCircle]);

const COPY_MASK = "•".repeat(12);
const COPY_GLYPHS = { "": "copy", copied: "check", failed: "warning" } as const;
const RETRACT_MS = 900;

/**
 * A value with a copy control. `inline` is one button in running text, `field`
 * is an ink field with a trailing button, and `masked` hides all but the last
 * four characters. The result is shown by the `<fp-icon>` and announced.
 *
 * Anatomy from `01.09 Copy text` in `design/fluid-plasma.figcraft`.
 *
 * @event text-copy - Cancelable. Fired before writing to the clipboard. `detail.value`.
 */
export class FpCopyText extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-copy-text";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "value",
    "display",
    "type",
    "label",
    "status",
    "copiednote",
    "failednote",
    "duration",
    "disabled",
  ];

  /** Text written to the clipboard. Falls back to the text content. @property */
  value: string = "";
  /** Shorter text shown in place of the value. @property */
  display: string = "";
  /** Presentation of the value. @property */
  type: "inline" | "field" | "masked" = "inline";
  /** Accessible name of the copy button. @property */
  label: string = "";
  /** Outcome of the last copy. Clears itself after `duration`. @property */
  status: "" | "copied" | "failed" = "";
  /** Message announced after a copy. @property */
  copiednote: string = "Copied";
  /** Message announced when the clipboard refuses. @property */
  failednote: string = "Couldn't copy";
  /** Milliseconds the outcome stays on screen. @property */
  duration: number = 2000;
  /** Prevents copying. @property */
  disabled: boolean = false;

  #timer = 0;
  #retract = 0;
  #attempt = 0;
  #popover: DropPopoverHandle | null = null;
  #popoverTrigger: HTMLElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#schedule();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    window.clearTimeout(this.#timer);
    this.#attempt++;
    this.#dropPopover();
  }

  #dropPopover(): void {
    window.clearTimeout(this.#retract);
    this.#retract = 0;
    this.#popover?.dispose();
    this.#popover = null;
    this.#popoverTrigger = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  /** Copies the value. Resolves to whether the clipboard accepted it. */
  async copy(): Promise<boolean> {
    const value = this.value || this.text;
    if (this.disabled || !value) return false;
    if (!emit(this, "text-copy", { cancelable: true, detail: { value } })) return false;
    const attempt = ++this.#attempt;
    let status: "copied" | "failed" = "copied";
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      status = "failed";
    }
    if (attempt !== this.#attempt || !this.isConnected) return status === "copied";
    this.status = status;
    this.#schedule();
    return status === "copied";
  }

  #schedule(): void {
    window.clearTimeout(this.#timer);
    if (!this.status) return;
    this.#timer = window.setTimeout(() => {
      if (this.isConnected) this.status = "";
    }, this.duration);
  }

  #build(): void {
    if (!this.isConnected) return;
    const inline = this.type === "inline";
    const value = this.value || this.text;
    const shown =
      this.display || (this.type === "masked" ? `${COPY_MASK}${value.slice(-4)}` : value);
    const shape = inline ? "inline" : "field";
    if (this.dataset.shape !== shape) {
      this.#dropPopover();
      this.dataset.shape = shape;
      this.replaceChildren();
    }
    const box = inline ? ensurePart(this, "button", "control") : ensurePart(this, "div", "field");
    const valuePart = ensurePart(box, "span", "value");
    setText(valuePart, shown);
    setAttr(valuePart, "aria-hidden", this.type === "masked" && !this.display ? "true" : null);
    const button = inline ? (box as HTMLButtonElement) : ensurePart(box, "button", "control");
    button.type = "button";
    button.disabled = this.disabled;
    const tail = value.slice(-4);
    const spoken =
      this.type === "masked" && !this.display
        ? tail
          ? `masked value ending in ${tail}`
          : "masked value"
        : shown;
    setAttr(button, "aria-label", this.label || `Copy ${spoken}`);
    ensureGlyph(button, "glyph", COPY_GLYPHS[this.status] ?? "copy");
    const note = ensurePart(this, "span", "note");
    setAttr(note, "role", "status");
    const message =
      this.status === "copied" ? this.copiednote : this.status === "failed" ? this.failednote : "";
    if (message) {
      window.clearTimeout(this.#retract);
      this.#retract = 0;
      ensureGlyph(note, "note-glyph", this.status === "failed" ? "warning-circle" : "check-circle");
      setText(ensurePart(note, "span", "note-text"), message);
      if (!this.#popover || this.#popoverTrigger !== button) {
        this.#dropPopover();
        this.#popoverTrigger = button;
        this.#popover = mountDropPopover(button, note, {
          container: this,
          variant: "fall",
          corner: 16,
          loop: true,
          wire: false,
          describing: true,
        });
      }
      this.#popover.open();
    } else {
      if (this.#popover) {
        this.#popover.close();
        if (this.#popover.mode === "static") {
          this.#dropPopover();
        } else if (!this.#retract) {
          this.#retract = window.setTimeout(() => this.#dropPopover(), RETRACT_MS);
        }
      }
      if (note.hasChildNodes()) note.replaceChildren();
    }
    this.setState(this.status || "idle");
  }

  #onClick = (event: Event): void => {
    if ((event.target as Element).closest('[data-fp-part="control"]')) void this.copy();
  };
}

FpCopyText.define();

/** Supported values of `FpCopyText.type`. */
export type FpCopyTextType = FpCopyText["type"];
