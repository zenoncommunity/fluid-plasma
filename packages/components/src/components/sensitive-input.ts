/**
 * Registers `<fp-sensitive-input>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconCopy } from "@znn/fp-icons/icons/copy.ts";
import { iconEyeSlash } from "@znn/fp-icons/icons/eye-slash.ts";
import { iconEye } from "@znn/fp-icons/icons/eye.ts";
import { iconInfo } from "@znn/fp-icons/icons/info.ts";
import { FpFormControl } from "../runtime/form-control.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { mountDropPopover, type DropPopoverHandle } from "../runtime/motion/drop-popover.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { ensureGlyph, setAttr, setText } from "../runtime/parts.ts";
import "./tooltip.ts";

FpIcon.provide([iconCheck, iconCopy, iconEye, iconEyeSlash, iconInfo]);

const COPIED_MS = 1600;
const RETRACT_MS = 900;

/**
 * A secret that stays masked until asked for: a password, key or recovery
 * phrase, with an optional copy button.
 *
 * Anatomy from `02.04 Sensitive input` in `design/fluid-plasma.figcraft`.
 *
 * @attr {boolean} hide-label - Keeps the label for assistive technology and hides it on screen.
 * @event copy - Fired after the value reaches the clipboard.
 */
export class FpSensitiveInput extends FpFormControl {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-sensitive-input";
  /** Selector for the inner control managed by Elena. */
  static override element: string = "input";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    "disabled",
    "required",
    "readonly",
    "autocomplete",
    "optional",
    "info",
    "size",
    "revealed",
    "copyable",
  ];

  /** Hint shown while empty. @property */
  placeholder: string = "";
  /** Shows the value but prevents editing. @property */
  readonly: boolean = false;
  /** Autofill hint, such as current-password. @property */
  autocomplete: string = "off";
  /** Whether the value is shown in clear text. @property */
  revealed: boolean = false;
  /** Adds a button that copies the value. @property */
  copyable: boolean = false;

  #timer = 0;
  #copied: "" | "Copied" | "Copy failed" = "";
  #drop: DropPopoverHandle | null = null;
  #note: HTMLElement | null = null;
  #spent = 0;
  #fadeFrame = 0;

  /** Native control used for input and validation. */
  protected override get control(): HTMLInputElement | null {
    return this.element as HTMLInputElement | null;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    window.clearTimeout(this.#timer);
    this.#copied = "";
    this.revealed = false;
    window.clearTimeout(this.#spent);
    cancelAnimationFrame(this.#fadeFrame);
    this.#fadeFrame = 0;
    this.#dropNote();
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const attr = (name: string, value: string) => (value ? html`${name}="${value}"` : nothing);
    return html`
      ${this.renderLabel()}
      <div class="field">
        <input
          id="${this.controlId}"
          type="password"
          value="${this.defaultValue}"
          spellcheck="false"
          autocapitalize="off"
          ${attr("name", this.name)}
          ${attr("placeholder", this.placeholder)}
          ${attr("autocomplete", this.autocomplete)}
          ${attr("aria-label", this.label ? "" : (this.getAttribute("aria-label") ?? ""))}
          ${attr("aria-describedby", this.describedBy)}
          ${this.error ? html`aria-invalid="true"` : nothing}
          ${this.disabled ? "disabled" : nothing}
          ${this.required ? "required" : nothing}
          ${this.readonly ? "readonly" : nothing}
        />
        <button type="button" class="action" data-action="reveal"></button>
        ${
          this.copyable
            ? html`<span class="copy-slot"
                ><button type="button" class="action" data-action="copy"></button
                ><span class="pour"></span
              ></span>`
            : nothing
        }
      </div>
      ${this.renderMessage()}
      <p class="copied" role="status"></p>
    `;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    super.updated();
    const control = this.control;
    if (!control) return;
    control.type = this.revealed ? "text" : "password";
    const subject = this.label || "value";
    const reveal = this.querySelector<HTMLButtonElement>('[data-action="reveal"]');
    if (reveal) {
      reveal.disabled = this.disabled;
      setAttr(reveal, "aria-label", `Show ${subject}`);
      setAttr(reveal, "aria-pressed", String(this.revealed));
      ensureGlyph(reveal, "glyph", this.revealed ? "eye-slash" : "eye");
    }
    this.#syncCopy();
  }

  #syncCopy(): void {
    const subject = this.label || "value";
    const copy = this.querySelector<HTMLButtonElement>('[data-action="copy"]');
    if (copy) {
      copy.disabled = this.disabled;
      setAttr(copy, "aria-label", `Copy ${subject}`);
      ensureGlyph(copy, "glyph", this.#copied === "Copied" ? "check" : "copy");
    }
    const status = this.querySelector(".copied");
    if (status) setText(status, this.#copied);
    this.#pour();
  }

  #dropNote(): void {
    this.#drop?.dispose();
    this.#drop = null;
    this.#note?.remove();
    this.#note = null;
  }

  /** Drops the outcome out of the copy button. */
  #pour(): void {
    const slot = this.querySelector<HTMLElement>(".pour");
    const button = this.querySelector<HTMLButtonElement>('[data-action="copy"]');
    if (this.#note && (!this.#note.isConnected || !button)) this.#dropNote();
    window.clearTimeout(this.#spent);
    if (!this.#copied || !slot || !button) {
      if (!this.#drop && !this.#note) return;
      this.#drop?.close();
      if (!this.#drop || this.#drop.mode === "static") {
        this.#dropNote();
      } else {
        this.#spent = window.setTimeout(() => this.#dropNote(), RETRACT_MS);
      }
      return;
    }
    if (!this.#note) {
      this.#note = document.createElement("span");
      this.#note.className = "note";
      this.#note.setAttribute("aria-hidden", "true");
      slot.append(this.#note);
    }
    setText(this.#note, this.#copied);
    this.#drop ??= mountDropPopover(button, this.#note, {
      container: slot,
      variant: "fall",
      corner: 16,
      loop: true,
      wire: false,
      describing: true,
    });
    this.#drop.open();
  }

  /** Puts the value on the clipboard. */
  async copyValue(): Promise<void> {
    let done = true;
    try {
      await navigator.clipboard.writeText(this.control?.value ?? this.value);
    } catch {
      done = false;
    }
    if (!this.isConnected) return;
    this.#copied = done ? "Copied" : "Copy failed";
    this.#syncCopy();
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => {
      this.#copied = "";
      if (this.isConnected) this.#syncCopy();
    }, COPIED_MS);
    if (done) this.dispatchEvent(new CustomEvent("copy", { bubbles: true, composed: true }));
  }

  #crossfade(button: HTMLElement): void {
    if (prefersReducedMotion()) return;
    cancelAnimationFrame(this.#fadeFrame);
    this.#fadeFrame = requestAnimationFrame(() => {
      this.#fadeFrame = 0;
      if (!this.isConnected) return;
      button.querySelector("fp-icon")?.animate(
        [
          { opacity: 0, transform: "scale(0.9)", filter: "blur(2px)" },
          { opacity: 1, transform: "scale(1)", filter: "blur(0px)" },
        ],
        { duration: 180, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    });
  }

  #onClick = (event: Event): void => {
    const action = (event.target as Element).closest<HTMLButtonElement>("[data-action]");
    if (!action || action.disabled) return;
    if (action.dataset.action === "reveal") {
      this.revealed = !this.revealed;
      this.#crossfade(action);
    } else void this.copyValue();
  };
}

FpSensitiveInput.define();
