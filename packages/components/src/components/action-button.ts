/**
 * Registers `<fp-action-button>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowUp } from "@znn/fp-icons/icons/arrow-up.ts";
import { iconWarning } from "@znn/fp-icons/icons/warning.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { mountLiquidButton, type LiquidButtonHandle } from "../runtime/motion/liquid-button.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconArrowUp, iconWarning]);

const SCALE = { m: 0.39, l: 0.47, xl: 0.8 } as const;

/** Lifecycle of the action, from idle through completion or failure. */
export type FpActionButtonState = "idle" | "pending" | "done" | "error";
/** Supported action button size values for `fp-action-button`. */
export type FpActionButtonSize = keyof typeof SCALE;

/**
 * The primary action as a liquid pill. A press swells it, floods it Zen green
 * and lets a note rise. A listener that sets `state="pending"` holds it on a
 * spinner until the work reports `done` or `error`.
 *
 * Under reduced motion, or without WebGL2, it is a static ink button.
 *
 * Anatomy from `01.01 Action button` in `design/fluid-plasma.figcraft`; motion
 * from `spikes/fluid-button/liquid.js`.
 *
 * @event action - Fired when the reader presses the button.
 */
export class FpActionButton extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-action-button";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "done", "error", "state", "size", "disabled"];

  /** Text on the button. @property */
  label: string = "Send";
  /** Note that rises when the action succeeds. @property */
  done: string = "Sent";
  /** Message shown in the error state. @property */
  error: string = "Something went wrong";
  /** Where the action stands. @property */
  state: FpActionButtonState = "idle";
  /** 45, 54 or 92 pixels tall. @property */
  size: FpActionButtonSize = "m";
  /** Prevents activation. @property */
  disabled: boolean = false;

  #liquid: LiquidButtonHandle | null = null;
  #signature = "";
  #observer: MutationObserver | null = null;
  #playing = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    if (
      !this.hasAttribute("label") &&
      this.textContent?.trim() &&
      !this.querySelector("[data-fp-part]")
    ) {
      this.label = this.textContent.trim();
      this.textContent = "";
    }
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#unmount();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #unmount(): void {
    this.#observer?.disconnect();
    this.#observer = null;
    this.#liquid?.dispose();
    this.#liquid = null;
    this.#signature = "";
    this.#playing = false;
    removePart(this, "stage");
  }

  #sync(): void {
    if (!this.isConnected) return;
    const liquid = !this.disabled && (this.state === "idle" || this.state === "done");
    if (liquid) this.#syncLiquid();
    else this.#syncStill();
    const message = ensurePart(this, "p", "message");
    message.setAttribute("role", "alert");
    setText(message, this.state === "error" ? this.error : "");
    if (this.lastElementChild !== message) this.append(message);
  }

  #syncLiquid(): void {
    removePart(this, "still");
    const signature = `${this.label}\0${this.done}\0${this.size}`;
    if (signature !== this.#signature) {
      this.#unmount();
      this.#signature = signature;
      const stage = ensurePart(this, "div", "stage");
      this.#liquid = mountLiquidButton(stage, {
        label: this.label,
        done: this.done,
        maxScale: SCALE[this.size] ?? SCALE.m,
      });
      this.#observer = new MutationObserver(() => this.#settle(stage));
      this.#observer.observe(stage, { attributes: true, attributeFilter: ["data-state"] });
    }
    if (this.state === "done" && !this.#playing) {
      this.#playing = true;
      this.#liquid?.press();
    }
  }

  #settle(stage: HTMLElement): void {
    if (stage.getAttribute("data-state") !== "rest") return;
    if (!this.#playing) return;
    this.#playing = false;
    if (this.state === "done") this.state = "idle";
  }

  #syncStill(): void {
    this.#unmount();
    const button = ensurePart(this, "button", "still");
    button.type = "button";
    const knob = ensurePart(button, "span", "knob");
    knob.setAttribute("aria-hidden", "true");
    if (this.state === "pending" && !this.disabled) {
      if (!knob.querySelector(FpSpinner.tagName)) {
        const spinner = document.createElement(FpSpinner.tagName);
        spinner.setAttribute("variant", "moon");
        spinner.setAttribute("tone", "on-accent");
        spinner.setAttribute("size", "s");
        knob.replaceChildren(spinner);
      }
    } else {
      knob.querySelector(FpSpinner.tagName)?.remove();
      ensureGlyph(knob, "glyph", this.state === "error" ? "warning" : "arrow-up");
    }
    setText(ensurePart(button, "span", "text"), this.label);
    button.disabled = this.disabled;
    setAttr(button, "aria-busy", this.state === "pending" ? "true" : null);
  }

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest("button");
    if (!button || this.disabled) return;
    if (button.getAttribute("data-fp-part") === "still") {
      if (this.state !== "error") return;
      this.state = "idle";
      this.#sync();
    } else if (this.#playing) {
      return;
    } else {
      this.#playing = true;
    }
    emit(this, "action");
    if (this.state !== "idle") this.#sync();
  };
}

FpActionButton.define();
