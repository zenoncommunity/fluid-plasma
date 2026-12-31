/**
 * Registers `<fp-radio>` and `<fp-radio-group>` and exports the corresponding element classes.
 *
 * @module
 */

import { html } from "@elenajs/core";
import { FpChoiceControl } from "../runtime/form-control.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { SpinnerSlot } from "../runtime/motion/spinner-slot.ts";

let groups = 0;

/**
 * A radio button. Radios with the same `name` form a group: the browser
 * handles arrow-key movement and single selection.
 */
export class FpRadio extends FpChoiceControl {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-radio";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "name",
    "value",
    "checked",
    "disabled",
    "required",
    "readonly",
    "error",
  ];

  #spinner = new SpinnerSlot();

  get #group(): Element | null {
    return this.closest?.("fp-radio-group") ?? null;
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const group = this.#group;
    return this.renderChoice({
      type: "radio",
      name: this.name || (group?.getAttribute("name") ?? ""),
      disabled: this.disabled || (group?.hasAttribute("disabled") ?? false),
      overlay: html`<span class="dot" aria-hidden="true"></span>`,
    });
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    super.updated();
    const disabled = this.disabled || (this.#group?.hasAttribute("disabled") ?? false);
    const blob = this.checked && !disabled && !this.readonly;
    this.toggleAttribute("data-blob", blob);
    const dot = this.querySelector(".dot");
    if (blob) {
      this.#spinner.sync(dot, {
        variant: "droplet",
        tone: "on-accent",
        size: 12,
        amplitude: 0.055,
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

  /** Updates component state after reading the native input. */
  protected override pulled(): void {
    const name = this.input?.name;
    const scope = this.input?.form ?? this.getRootNode();
    const searchable =
      scope instanceof HTMLFormElement || scope instanceof Document || scope instanceof ShadowRoot;
    if (!name || !searchable) return;
    for (const peer of scope.querySelectorAll<FpRadio>("fp-radio")) {
      if (peer !== this && peer.input?.name === name) peer.checked = peer.input.checked;
    }
  }
}

/**
 * Groups radios under an accessible label. Pass `label` for the visible group
 * name; `name` and `disabled` apply to every radio inside.
 */
export class FpRadioGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-radio-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "name", "orientation", "help", "error", "disabled"];

  /** Visible group name. @property */
  label: string = "";
  /** Name copied to every radio. @property */
  name: string = "";
  /** Arrangement of radio options within the group. @property */
  orientation: "vertical" | "horizontal" = "vertical";
  /** Hint shown below the options. @property */
  help: string = "";
  /** Error message; marks the group invalid while set. @property */
  error: string = "";
  /** Disables every radio inside. @property */
  disabled: boolean = false;

  #internals = typeof this.attachInternals === "function" ? this.attachInternals() : null;
  #messageId = `fp-radio-group-${++groups}-message`;
  #observer: MutationObserver | null = null;
  #legend: HTMLSpanElement | null = null;
  #message: HTMLParagraphElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver((records) => {
      if (records.some((record) => this.#hasRadioChange(record))) this.#sync();
    });
    this.#observer.observe(this, { childList: true, subtree: true });
  }

  #hasRadioChange(record: MutationRecord): boolean {
    for (const node of [...record.addedNodes, ...record.removedNodes]) {
      if (!(node instanceof Element)) continue;
      if (node === this.#legend || node === this.#message) continue;
      if (node.localName === "fp-radio" || node.querySelector("fp-radio")) return true;
    }
    return false;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (this.#internals) {
      this.#internals.role = "radiogroup";
      this.#internals.ariaLabel = this.label || null;
      this.#internals.ariaInvalid = this.error ? "true" : null;
      this.#internals.ariaDisabled = this.disabled ? "true" : null;
    }
    this.#sync();
  }

  #sync(): void {
    for (const radio of this.querySelectorAll<FpRadio>("fp-radio")) {
      if (this.name && radio.getAttribute("name") !== this.name) {
        radio.name = this.name;
        radio.setAttribute("name", this.name);
      }
      const input = radio.querySelector("input");
      const disabled = radio.hasAttribute("disabled") || this.disabled;
      if (input && (input.name !== (radio.name ?? "") || input.disabled !== disabled)) {
        radio.requestUpdate?.();
      }
    }
    this.#syncLegend();
    this.#syncMessage();
  }

  #syncLegend(): void {
    if (!this.label) {
      this.#legend?.remove();
      return;
    }
    if (!this.#legend) {
      this.#legend = document.createElement("span");
      this.#legend.className = "legend";
      this.#legend.setAttribute("aria-hidden", "true");
    }
    if (this.#legend.textContent !== this.label) this.#legend.textContent = this.label;
    if (this.firstElementChild !== this.#legend) this.prepend(this.#legend);
  }

  #syncMessage(): void {
    const text = this.error || this.help;
    if (!text) {
      this.#message?.remove();
      if (this.getAttribute("aria-describedby") === this.#messageId) {
        this.removeAttribute("aria-describedby");
      }
      return;
    }
    if (!this.#message) {
      this.#message = document.createElement("p");
      this.#message.className = "message";
      this.#message.id = this.#messageId;
    }
    if (this.#message.textContent !== text) this.#message.textContent = text;
    const part = this.error ? "error" : "help";
    if (this.#message.dataset["part"] !== part) this.#message.dataset["part"] = part;
    if (this.lastElementChild !== this.#message) this.append(this.#message);
    this.setAttribute("aria-describedby", this.#messageId);
  }
}

FpRadio.define();
FpRadioGroup.define();
