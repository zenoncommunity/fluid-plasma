/**
 * Registers `<fp-choice-card>` and `<fp-selectable-card-group>` and exports the corresponding element classes.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { FpChoiceControl } from "../runtime/form-control.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconCheck]);

const NEXT_KEYS = ["ArrowRight", "ArrowDown"];
const BACK_KEYS = ["ArrowLeft", "ArrowUp"];

let cardGroups = 0;

/**
 * A whole card that is one radio button or checkbox.
 *
 * Anatomy from `03.05 Choice card` in `design/fluid-plasma.figcraft`.
 */
export class FpChoiceCard extends FpChoiceControl {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-choice-card";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "name",
    "value",
    "checked",
    "disabled",
    "required",
    "readonly",
    "error",
    "type",
    "heading",
    "description",
  ];

  /** Radio or checkbox. A group sets this for its cards. @property */
  type: "" | "radio" | "checkbox" = "";
  /** Title of the card. @property */
  heading: string = "";
  /** Line under the title. @property */
  description: string = "";

  /** The resolved kind of control. */
  get kind(): "radio" | "checkbox" {
    const group = this.closest?.("fp-selectable-card-group");
    const type = this.type || group?.getAttribute("type");
    return type === "checkbox" ? "checkbox" : "radio";
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const group = this.closest?.("fp-selectable-card-group");
    const name = this.name || (group?.getAttribute("name") ?? "");
    const disabled = this.disabled || (group?.hasAttribute("disabled") ?? false);
    return html`
      <label>
        <input
          type="${this.kind}"
          value="${this.value}"
          ${name ? html`name="${name}"` : nothing}
          ${this.defaultChecked ? "checked" : nothing}
          ${disabled ? "disabled" : nothing}
          ${this.required ? "required" : nothing}
          ${this.readonly ? html`aria-readonly="true"` : nothing}
          ${this.error ? html`aria-invalid="true"` : nothing}
        />
        <span class="mark" aria-hidden="true"><fp-icon name="check"></fp-icon></span>
        <span class="copy">
          <span class="heading">${this.heading || this.text}</span>
          ${this.description ? html`<span class="description">${this.description}</span>` : nothing}
        </span>
      </label>
    `;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.heading && !this.text.trim()) this.warnMissingAccessibleName();
  }

  /** Updates component state after reading the native input. */
  protected override pulled(): void {
    const name = this.input?.name;
    const scope = this.input?.form ?? this.getRootNode();
    const searchable =
      scope instanceof HTMLFormElement || scope instanceof Document || scope instanceof ShadowRoot;
    if (!name || !searchable || this.kind !== "radio") return;
    for (const peer of scope.querySelectorAll<FpChoiceCard>("fp-choice-card")) {
      if (peer !== this && peer.input?.name === name) peer.checked = peer.input.checked;
    }
  }
}

FpChoiceCard.define();

/**
 * A set of `fp-choice-card`s under one name. Arrow keys move between cards.
 *
 * Anatomy from `03.06 Selectable card group` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Native change from the card that was picked.
 * @slot - The `fp-choice-card` elements.
 */
export class FpSelectableCardGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-selectable-card-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "name",
    "type",
    "layout",
    "help",
    "error",
    "disabled",
    "required",
  ];

  /** Visible group name. @property */
  label: string = "";
  /** Name copied to every card. @property */
  name: string = "";
  /** One choice or several. @property */
  type: "radio" | "checkbox" = "radio";
  /** Cards side by side or stacked. @property */
  layout: "row" | "column" = "column";
  /** Hint shown below the cards. @property */
  help: string = "";
  /** Error message; marks the group invalid while set. @property */
  error: string = "";
  /** Disables every card. @property */
  disabled: boolean = false;
  /** Requires at least one card. @property */
  required: boolean = false;

  #id = `fp-cards-${++cardGroups}`;
  #observer: MutationObserver | null = null;

  /** Values of the checked cards. */
  get values(): string[] {
    return this.#inputs()
      .filter((input) => input.checked)
      .map((input) => input.value);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("change", this.#onChange);
    this.#observer = new MutationObserver((records) => {
      if (records.some((record) => this.#hasCardChange(record))) this.#sync();
    });
    this.#observer.observe(this, { childList: true, subtree: true });
    this.#sync();
  }

  #hasCardChange(record: MutationRecord): boolean {
    for (const node of [...record.addedNodes, ...record.removedNodes]) {
      if (!(node instanceof Element)) continue;
      if (node.hasAttribute("data-fp-part")) continue;
      if (node.localName === "fp-choice-card" || node.querySelector("fp-choice-card")) return true;
    }
    return false;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("change", this.#onChange);
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
    queueMicrotask(() => this.#sync());
  }

  #cards(): FpChoiceCard[] {
    return [...this.querySelectorAll<FpChoiceCard>("fp-choice-card")];
  }

  #inputs(): HTMLInputElement[] {
    return [...this.querySelectorAll<HTMLInputElement>("fp-choice-card input")];
  }

  #sync(): void {
    if (!this.isConnected) return;
    const legend = ensurePart(this, "span", "legend");
    legend.id = `${this.#id}-legend`;
    setText(legend, this.label);
    if (this.firstElementChild !== legend) this.prepend(legend);
    const cards = ensurePart(this, "div", "cards");
    adoptChildren(this, () => cards);

    const text = this.error || this.help;
    if (text) {
      const message = ensurePart(this, "p", "message");
      message.id = `${this.#id}-message`;
      setText(message, text);
      message.toggleAttribute("data-error", Boolean(this.error));
    } else {
      removePart(this, "message");
    }

    setAttr(this, "role", this.type === "radio" ? "radiogroup" : "group");
    setAttr(this, "aria-labelledby", this.label ? legend.id : null);
    setAttr(this, "aria-describedby", text ? `${this.#id}-message` : null);
    setAttr(this, "aria-invalid", this.error && this.type === "radio" ? "true" : null);

    for (const card of this.#cards()) {
      const input = card.input;
      const disabled = card.hasAttribute("disabled") || this.disabled;
      const name = card.getAttribute("name") || this.name;
      if (
        input &&
        (input.type !== card.kind || input.disabled !== disabled || input.name !== name)
      ) {
        card.requestUpdate();
      }
    }
    this.#validate();
    this.#rove();
  }

  #validate(): void {
    const inputs = this.#inputs();
    const [first] = inputs;
    if (!first) return;
    if (this.type === "radio") {
      first.required = this.required;
      first.setCustomValidity(this.error);
      return;
    }
    const missing = this.required && !inputs.some((input) => input.checked);
    first.setCustomValidity(this.error || (missing ? "Choose at least one" : ""));
  }

  #rove(current?: HTMLInputElement): void {
    if (this.type !== "checkbox") return;
    const inputs = this.#inputs();
    const enabled = inputs.filter((input) => !input.disabled);
    const held = enabled.find((input) => input.getAttribute("tabindex") === "0");
    const stop = current ?? held ?? enabled.find((input) => input.checked) ?? enabled[0];
    for (const input of inputs) input.tabIndex = input === stop ? 0 : -1;
  }

  #onChange = (): void => {
    queueMicrotask(() => {
      if (this.isConnected) this.#validate();
    });
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (this.type !== "checkbox") return;
    const forward = NEXT_KEYS.includes(event.key);
    const edge = event.key === "Home" || event.key === "End";
    if (!forward && !edge && !BACK_KEYS.includes(event.key)) return;
    const enabled = this.#inputs().filter((input) => !input.disabled);
    const index = enabled.indexOf(event.target as HTMLInputElement);
    if (index < 0) return;
    event.preventDefault();
    let next = (index + (forward ? 1 : -1) + enabled.length) % enabled.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = enabled.length - 1;
    this.#rove(enabled[next]);
    enabled[next]!.focus();
  };
}

FpSelectableCardGroup.define();
