/**
 * Registers `<fp-switch>` and exports the corresponding element class.
 *
 * @module
 */

import { html } from "@elenajs/core";
import { SpinnerSlot } from "../runtime/motion/spinner-slot.ts";
import { FpCheckbox } from "./checkbox.ts";

/** An on/off switch for settings that apply immediately. */
export class FpSwitch extends FpCheckbox {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-switch";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "name",
    "value",
    "checked",
    "disabled",
    "required",
    "readonly",
    "error",
    "saving",
    "size",
  ];

  /** Shows a spinner in the thumb and holds the state until it clears. @property */
  saving: boolean = false;
  /** Size of the switch track and thumb. @property */
  size: "s" | "m" = "m";

  #spinner = new SpinnerSlot();

  /** Whether activation must leave the checked state unchanged. */
  protected override get held(): boolean {
    return this.readonly || this.saving;
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return this.renderChoice({
      type: "checkbox",
      role: "switch",
      overlay: html`<span class="thumb" aria-hidden="true"></span>`,
    });
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    super.updated();
    if (this.saving) this.input?.setAttribute("aria-busy", "true");
    else this.input?.removeAttribute("aria-busy");
    const thumb = this.querySelector(".thumb");
    const blob = this.checked && !this.saving && !this.disabled && !this.readonly;
    this.toggleAttribute("data-blob", blob);
    if (this.saving) {
      this.#spinner.sync(thumb, {
        variant: "droplet",
        size: this.size === "s" ? 8 : 12,
      });
    } else if (blob) {
      this.#spinner.sync(thumb, {
        variant: "droplet",
        tone: "on-accent",
        size: this.size === "s" ? 16 : 20,
        amplitude: 0.042,
      });
    } else {
      this.#spinner.sync(null, { variant: "droplet" });
    }
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#spinner.dispose();
  }
}

FpSwitch.define();

/** Supported values of `FpSwitch.size`. */
export type FpSwitchSize = FpSwitch["size"];
