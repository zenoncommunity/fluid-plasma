import { Anchored } from "./anchored.ts";
import { emit } from "./events.ts";
import { FpBase } from "./fp-base.ts";
import { internals, setFormValue, setValidity } from "./internals.ts";
import { ensurePart, removePart, setAttr, setText } from "./parts.ts";

let fieldIds = 0;

/** Value and constraint state passed to the form internals. */
export interface FieldSubmission {
  /** Value associated with this entry. */
  value: string | FormData | null;
  /** Element to focus for invalid input. */
  anchor: HTMLElement;
  /** Message used when `required` and nothing is picked. */
  missing?: string;
  /** Message used when the entry cannot be accepted. */
  invalid?: string;
}

/**
 * Shared behavior for form-associated composite fields built in light DOM:
 * the label, the message, form reset and disabling, validity, and a panel
 * that pours out of the field.
 */
export abstract class FpFieldBase extends FpBase {
  /** Opts this custom element into native form association. */
  static formAssociated: boolean = true;

  /** Name sent with the form. @property */
  name: string = "";
  /** Current value. The first one is what a form reset restores. @property */
  value: string = "";
  /** Visible label above the field. @property */
  label: string = "";
  /** Hint shown with the field. @property */
  help: string = "";
  /** Error message; marks the field invalid while set. @property */
  error: string = "";
  /** Prevents interaction and leaves the value out of the form. @property */
  disabled: boolean = false;
  /** Requires a value before the form submits. @property */
  required: boolean = false;
  /** Marks the field as optional beside its label. @property */
  optional: boolean = false;

  /** Unique prefix for field and message IDs. */
  protected readonly uid: string = `fp-field-${++fieldIds}`;

  #default: string | null = null;
  #formDisabled = false;
  #observer: MutationObserver | null = null;
  #anchored: Anchored | null = null;
  #poured = false;

  /** Form that owns this control, if any. */
  get form(): HTMLFormElement | null {
    return internals(this)?.form ?? null;
  }

  /** Current browser constraint state, when available. */
  get validity(): ValidityState | undefined {
    return internals(this)?.validity;
  }

  /** Browser validation message or an empty string when valid. */
  get validationMessage(): string {
    return internals(this)?.validationMessage ?? "";
  }

  /** Checks form constraints and returns whether the control is valid. */
  checkValidity(): boolean {
    return internals(this)?.checkValidity() ?? true;
  }

  /** Checks constraints and asks the browser to present any validation error. */
  reportValidity(): boolean {
    return internals(this)?.reportValidity() ?? true;
  }

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (name === "value" && this.#default !== null) this.#default = newValue ?? "";
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.#default ??= this.getAttribute("value") ?? this.value;
    super.connectedCallback();
    this.addEventListener("focusout", this.#onLeave);
    document.addEventListener("pointerdown", this.#onOutside, true);
    this.#observer = new MutationObserver(() => this.sync());
    this.#observer.observe(this, { childList: true });
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("focusout", this.#onLeave);
    document.removeEventListener("pointerdown", this.#onOutside, true);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#anchored?.dispose();
    this.#anchored = null;
    this.#poured = false;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** Restores the initial field state when its form resets. */
  formResetCallback(): void {
    this.value = this.#default ?? "";
    this.restore();
    this.sync();
  }

  /** Applies the disabled state inherited from the form or fieldset. */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled;
    this.sync();
  }

  /** Whether the field is disabled. */
  protected get off(): boolean {
    return this.disabled || this.#formDisabled;
  }

  /** Brings the light DOM up to date with the properties. */
  protected abstract sync(): void;

  /** Drops typed state after a form reset. */
  protected restore(): void {}

  /** Closes any panel once the reader has left. */
  protected dismiss(): void {}

  /** Dispatches a field event with the supplied detail. */
  protected announce(name: string, detail: unknown): void {
    emit(this, name, { detail });
  }

  /** Updates the field label and associates it with the supplied control ID. */
  protected syncLabel(forId: string | null): HTMLElement | null {
    if (!this.label) {
      removePart(this, "label-row");
      return null;
    }
    const row = ensurePart(this, "div", "label-row");
    if (this.firstElementChild !== row) this.prepend(row);
    const label = ensurePart(row, "label", "label");
    label.id = `${this.uid}-label`;
    setAttr(label, "for", forId);
    setText(label, this.label);
    if (this.optional) setText(ensurePart(row, "span", "optional"), "Optional");
    else removePart(row, "optional");
    return label;
  }

  /** Writes the help or error line and returns its id while it has text. */
  protected syncMessage(): string | null {
    const message = ensurePart(this, "p", "message");
    message.id = `${this.uid}-message`;
    setText(message, this.error || this.help);
    message.toggleAttribute("data-error", Boolean(this.error));
    if (this.lastElementChild !== message) this.append(message);
    this.toggleAttribute("data-invalid", Boolean(this.error));
    this.toggleAttribute("data-off", this.off);
    return this.error || this.help ? message.id : null;
  }

  /** Updates the submitted value and validation state. */
  protected submit({ value, anchor, missing, invalid }: FieldSubmission): void {
    setFormValue(this, this.off ? null : value, this.value);
    if (this.off) setValidity(this, {});
    else if (this.error) setValidity(this, { customError: true }, this.error, anchor);
    else if (invalid) setValidity(this, { customError: true }, invalid, anchor);
    else if (this.required && missing) setValidity(this, { valueMissing: true }, missing, anchor);
    else setValidity(this, {});
  }

  /** Creates or reuses the overlay layer and its panel. */
  protected ensureLayer(): {
    /** Overlay container for the panel. */
    layer: HTMLElement;
    /** Floating element containing the panel content. */
    panel: HTMLElement;
  } {
    const layer = ensurePart(this, "div", "layer");
    setAttr(layer, "popover", "manual");
    return { layer, panel: ensurePart(layer, "div", "panel") };
  }

  /** Opens, places or retracts the panel to match `open`. */
  protected pour(open: boolean, trigger: HTMLElement, corner: number): void {
    const { layer, panel } = this.ensureLayer();
    this.#anchored ??= new Anchored({
      host: this,
      layer,
      panel,
      trigger,
      variant: "fall",
      corner,
      gap: 8,
      placement: () => "bottom",
    });
    if (open && !this.#poured) {
      this.#poured = true;
      this.#anchored.show();
    } else if (!open && this.#poured) {
      this.#poured = false;
      this.#anchored.hide();
    } else if (open) {
      this.#anchored.place();
    }
  }

  /** Focuses the target once the panel becomes visible. */
  protected focusWhenShown(target: HTMLElement | null | undefined): void {
    this.#anchored?.focus(target);
  }

  #onLeave = (event: FocusEvent): void => {
    if (event.relatedTarget && !this.contains(event.relatedTarget as Node)) this.dismiss();
  };

  #onOutside = (event: Event): void => {
    if (event.target instanceof Node && this.contains(event.target)) return;
    if (!event.composedPath().includes(this)) this.dismiss();
  };
}
