/**
 * Registers `<fp-select>` and exports the corresponding element class.
 *
 * @module
 */

import { html } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconInfo } from "@znn/fp-icons/icons/info.ts";
import { Anchored } from "../runtime/anchored.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import {
  checkValidity,
  internals,
  reportValidity,
  setFormValue,
  setValidity,
} from "../runtime/internals.ts";
import { LabelInfo } from "../runtime/label-info.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { SpinnerSlot } from "../runtime/motion/spinner-slot.ts";
import {
  computeOverlayPosition,
  isOverlayPlacement,
  overlayAvailableHeight,
  type OverlayPlacement,
} from "../runtime/overlay-position.ts";
import { FpOption } from "./option.ts";
import "./tooltip.ts";

FpIcon.provide([iconInfo]);

function supportsPopover(el: HTMLElement): boolean {
  return typeof el.showPopover === "function";
}

const TYPEAHEAD_RESET_MS = 1000;
const PAGE_JUMP = 10;
const PANEL_MARGIN = 6;
const POUR_GAP = 15;
const VIEWPORT_PADDING = 8;

let panelSequence = 0;

type InitialFocus = "selected-first" | "first" | "last";

function nextTypeaheadMatch(
  labels: string[],
  search: string,
  currentLabel: string | null,
): string | null {
  if (labels.length === 0 || search === "") return null;
  const isRepeated = search.length > 1 && Array.from(search).every((char) => char === search[0]);
  const needle = (isRepeated ? search[0]! : search).toLowerCase();
  const startIndex = currentLabel ? Math.max(labels.indexOf(currentLabel), 0) : 0;
  let wrapped = labels.map((_, index) => labels[(startIndex + index) % labels.length]!);
  if (needle.length === 1 && currentLabel !== null) {
    wrapped = wrapped.filter((label) => label !== currentLabel);
  }
  return wrapped.find((label) => label.toLowerCase().startsWith(needle)) ?? null;
}

/**
 * Picks one value, or several, from a list of `fp-option`s in an ink menu.
 *
 * Anatomy from `02.11 Select` and `05.03 Menu` in `design/fluid-plasma.figcraft`.
 *
 * @attr {boolean} hide-label - Keeps the label for assistive technology and hides it on screen.
 * @slot - The options.
 * @slot title - A heading above the options.
 * @slot empty - Shown when there is no option. Defaults to "No results".
 */
export class FpSelect extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-select";
  /** Enables rendering into a shadow root. */
  static override shadow = "open" as const;
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "value",
    "label",
    "placeholder",
    "placement",
    "multiple",
    "disabled",
    "required",
    "error",
    "open",
    "help",
    "optional",
    "info",
    "size",
    "loading",
  ];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "[data-fp-part='field']";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["change", "open", "close"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "title", "empty"];
  /** Opts this custom element into native form association. */
  static formAssociated: boolean = true;

  /** Value of the current selection. */
  value: string = "";
  /** Visible label above the trigger, and its accessible name. @property */
  label: string = "";
  /** Hint displayed while the field is empty. */
  placeholder: string = "";
  /** Preferred side and alignment relative to the trigger. */
  placement: OverlayPlacement = "bottom-start";
  /** Allows more than one selected option. */
  multiple: boolean = false;
  /** Prevents user interaction. */
  disabled: boolean = false;
  /** Requires a value for form submission. */
  required: boolean = false;
  /** Error message; marks the field invalid while set. @property */
  error: string = "";
  /** Whether the panel is open. */
  open: boolean = false;
  /** Hint shown below the trigger. @property */
  help: string = "";
  /** Marks the field as optional beside its label. @property */
  optional: boolean = false;
  /** Extra explanation, shown in a tooltip beside the label. @property */
  info: string = "";
  /** Trigger height. `xs` is the compact 32px that matches a small toggle group. @property */
  size: "xs" | "s" | "m" | "l" = "m";
  /** Shows a spinner while the options load. @property */
  loading: boolean = false;

  private readonly panelId = `fp-select-panel-${++panelSequence}`;
  private readonly messageId = `${this.panelId}-message`;
  private readonly labelInfo = new LabelInfo();
  private readonly triggerSpinner = new SpinnerSlot();
  private readonly panelSpinner = new SpinnerSlot();
  private panelRef: HTMLDivElement | null = null;
  private anchored: Anchored | null = null;
  private firstContent: ReturnType<typeof html> | null = null;
  private contentMarkup = "";
  private itemsSlotRef: HTMLSlotElement | null = null;
  private items: FpOption[] = [];
  private selectedValues: string[] = [];
  private restoreValues: string[] | null = null;
  private presented = false;
  private pendingInitialFocus: InitialFocus | null = null;
  private pendingTypeahead: string | null = null;
  private typeaheadString = "";
  private typeaheadTimer = 0;
  private reposition: (() => void) | null = null;
  private onDocumentPointerDown: ((event: Event) => void) | null = null;
  private onDocumentKeyDown: ((event: KeyboardEvent) => void) | null = null;

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const message = this.error || this.help;
    const list = this.loading ? "loading" : this.items.length > 0 ? "items" : "empty";
    return html`
      <style>
        :host {
          --_height: var(--fp-control-height-s);
          --_radius: var(--fp-radius-m);
          --_pad: 1rem;
          --_font: var(--fp-ui-fsize-field);
          display: inline-grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 0.375rem;
          position: relative;
          vertical-align: top;
          inline-size: var(--fp-select-width, 16rem);
          max-inline-size: 100%;
          color: var(--fp-text-default);
          font-family: var(--fp-font-body);
          font-size: var(--_font);
        }
        :host([size="xs"]) {
          --_height: var(--fp-ui-control-height);
          --_radius: calc(var(--fp-radius-m) * 0.75);
          --_pad: 0.625rem;
          --_font: var(--fp-ui-fsize-caption);
        }
        :host([size="s"]) {
          --_height: var(--fp-ui-row-height);
          --_radius: calc(var(--fp-radius-m) * 0.75);
          --_pad: 0.75rem;
          --_font: var(--fp-ui-fsize-small);
        }
        :host([size="l"]) {
          --_height: var(--fp-control-height-l);
          --_font: var(--fp-fsize-0);
        }
        .label-row {
          display: flex;
          align-items: center;
          gap: 0.25rem;
          min-inline-size: 0;
          font-size: var(--fp-ui-fsize-caption);
          line-height: 1.25;
          color: var(--fp-text-muted);
        }
        .label-row[data-empty="true"],
        .optional[data-show="false"],
        .info-slot:empty,
        .message[data-kind="none"] {
          display: none;
        }
        :host([required]) .label::after {
          content: " *";
          color: var(--fp-status-error);
        }
        :host([hide-label]) .label-row {
          position: absolute;
          inline-size: 1px;
          block-size: 1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
        }
        .info {
          display: inline-grid;
          place-items: center;
          padding: 0;
          border: 0;
          border-radius: var(--fp-radius-pill);
          background: transparent;
          color: inherit;
          font-size: 0.875rem;
          cursor: help;
        }
        .info:focus-visible {
          outline: 2px solid transparent;
          box-shadow: var(--fp-halo-page-focus);
        }
        .field {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          box-sizing: border-box;
          inline-size: 100%;
          min-block-size: var(--_height);
          padding: 0.25rem var(--_pad);
          border-radius: var(--_radius);
          corner-shape: var(--fp-corner-shape);
          outline: 1px solid transparent;
          background: var(--fp-ink);
          box-shadow: var(--fp-top-light);
          color: var(--fp-ink-text-strong);
          line-height: 1.4;
          text-align: start;
          cursor: pointer;
          transition:
            box-shadow 180ms var(--fp-motion-ease-snap),
            outline-color 180ms var(--fp-motion-ease-snap),
            background-color 120ms ease;
        }
        .field:hover {
          background: var(--fp-ink-hover);
        }
        .field:focus-visible,
        :host([data-state="open"]) .field {
          outline-width: 2px;
          box-shadow: var(--fp-top-light), var(--fp-halo-ink-focus);
        }
        :host([error]) .field,
        :host([error]) .field:focus-visible {
          box-shadow: var(--fp-top-light), var(--fp-halo-ink-error);
        }
        :host([disabled]) .field {
          background: var(--fp-button-disabled);
          box-shadow: none;
          color: var(--fp-text-inactive);
          cursor: not-allowed;
        }
        .content {
          display: contents;
        }
        .value,
        .placeholder {
          flex: 1;
          min-inline-size: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .placeholder {
          color: var(--fp-ink-text);
        }
        :host([disabled]) .placeholder {
          color: inherit;
        }
        .chips {
          flex: 1;
          min-inline-size: 0;
          display: flex;
          flex-wrap: wrap;
          gap: 0.375rem;
        }
        .chip {
          display: inline-flex;
          align-items: center;
          gap: 0.375rem;
          min-block-size: 1.6875rem;
          padding-inline: 0.625rem 0.5rem;
          border-radius: var(--fp-radius-s);
          corner-shape: var(--fp-corner-shape);
          background: var(--fp-ink-line);
          font-size: var(--fp-ui-fsize-small);
          line-height: 1.2;
        }
        .chip-label {
          text-box: trim-both cap alphabetic;
        }
        .chip-remove {
          display: inline-grid;
          place-items: center;
          padding: 0.0625rem;
          border: 0;
          border-radius: var(--fp-radius-pill);
          background: transparent;
          color: var(--fp-ink-text);
          cursor: pointer;
        }
        .chip-remove:hover {
          color: var(--fp-ink-text-strong);
        }
        .chip-remove:focus-visible {
          outline: 2px solid transparent;
          box-shadow: var(--fp-halo-ink-focus);
        }
        .chip-remove svg {
          inline-size: 0.6875rem;
          block-size: 0.6875rem;
        }
        .caret {
          flex: none;
          color: var(--fp-ink-text);
          transition: rotate 180ms var(--fp-motion-ease-snap);
        }
        :host([data-state="open"]) .caret {
          rotate: 180deg;
        }
        .busy {
          display: none;
          flex: none;
          inline-size: 1rem;
          block-size: 1rem;
        }
        :host([loading]) .busy {
          display: inline-grid;
          place-items: center;
        }
        :host([loading]) .caret {
          display: none;
        }
        .message {
          margin: 0;
          font-size: var(--fp-ui-fsize-caption);
          line-height: 1.25;
          color: var(--fp-text-muted);
        }
        .message[data-kind="error"] {
          color: var(--fp-status-error);
        }
        :host([disabled]) :is(.label-row, .message) {
          color: var(--fp-text-inactive);
        }
        .layer {
          position: fixed;
          inset: auto;
          margin: 0;
          padding: 0;
          border: 0;
          background: transparent;
          overflow: visible;
          display: none;
        }
        .layer[data-open],
        .layer:popover-open {
          display: block;
        }
        .layer[data-closing] {
          pointer-events: none;
        }
        .layer[data-liquid="true"] > .panel {
          box-shadow: none;
        }
        .panel {
          position: relative;
          display: flex;
          flex-direction: column;
          box-sizing: border-box;
          min-inline-size: 10rem;
          max-inline-size: calc(100vw - 1rem);
          padding: 0;
          border: 0;
          border-radius: var(--fp-menu-radius);
          corner-shape: var(--fp-corner-shape);
          outline: 1px solid transparent;
          background: var(--fp-ink);
          box-shadow: var(--fp-top-light);
          color: var(--fp-ink-text-strong);
          color-scheme: dark;
          font-family: var(--fp-font-body);
          font-size: var(--fp-ui-fsize-label);
          overflow: hidden;
        }
        @media (prefers-reduced-motion: reduce) {
          .field,
          .caret {
            transition: none;
          }
        }
        .panel-title {
          padding: 0.625rem 1rem 0;
          font-size: var(--fp-ui-fsize-count);
          color: var(--fp-ink-text);
        }
        .panel-title[hidden] {
          display: none;
        }
        .panel-items {
          flex: 1;
          min-block-size: 0;
          overflow-y: auto;
          overscroll-behavior: contain;
          padding: var(--fp-menu-inset);
          display: flex;
          flex-direction: column;
          gap: 0.125rem;
        }
        .empty,
        .pending {
          display: none;
          align-items: center;
          gap: 0.625rem;
          padding: 1rem 1.125rem;
          color: var(--fp-ink-text);
        }
        .panel[data-list="empty"] .empty,
        .panel[data-list="loading"] .pending {
          display: flex;
        }
        .panel[data-list="empty"] .panel-items,
        .panel[data-list="loading"] .panel-items {
          display: none;
        }
        .pending-spinner {
          display: inline-grid;
          place-items: center;
          inline-size: 1rem;
          block-size: 1rem;
        }
        ::slotted(fp-option) {
          display: flex;
          flex: none;
          align-items: center;
          gap: 0.625rem;
          box-sizing: border-box;
          min-block-size: var(--fp-ui-row-height);
          padding: 0.25rem 0.625rem;
          border-radius: var(--fp-menu-row-radius);
          corner-shape: var(--fp-corner-shape);
          outline: 1px solid transparent;
          line-height: 1.3;
          cursor: pointer;
        }
        ::slotted(fp-option:hover) {
          background: var(--fp-ink-line);
        }
        ::slotted(fp-option:focus-visible) {
          outline-width: 2px;
          box-shadow: var(--fp-halo-ink-focus);
        }
        ::slotted(fp-option[aria-disabled="true"]) {
          background: transparent;
          color: var(--fp-text-inactive);
          cursor: not-allowed;
        }
        ::slotted(fp-option[type="title"]) {
          min-block-size: 1.75rem;
          padding-block: 0.25rem 0;
          background: transparent;
          color: var(--fp-ink-text);
          font-size: var(--fp-ui-fsize-count);
          cursor: default;
        }
        ::slotted(fp-option[type="divider"]) {
          min-block-size: 0;
          block-size: 1px;
          margin: 0.25rem 0.625rem;
          padding: 0;
          border-radius: 0;
          background: var(--fp-ink-line);
          cursor: default;
        }
      </style>
      <div class="label-row" part="label-row" data-empty="${this.label ? "false" : "true"}">
        <span class="label" part="label" data-fp-part="label">${this.label}</span>
        <span class="optional" part="optional" data-show="${this.optional ? "true" : "false"}"
          >Optional</span
        >
        <span class="info-slot"></span>
      </div>
      <div
        class="field"
        part="field"
        data-fp-part="field"
        role="combobox"
        tabindex="${this.disabled ? "-1" : "0"}"
        aria-haspopup="listbox"
        aria-expanded="${this.open ? "true" : "false"}"
        aria-controls="${this.panelId}"
        aria-label="${this.label || this.placeholder || "select"}"
        aria-describedby="${message ? this.messageId : ""}"
        aria-invalid="${this.error ? "true" : "false"}"
        aria-required="${this.required ? "true" : "false"}"
        aria-busy="${this.loading ? "true" : "false"}"
        aria-disabled="${this.disabled ? "true" : "false"}"
      >
        <span class="content">${(this.firstContent ??= this.renderContent())}</span>
        <span class="busy" aria-hidden="true"></span>
        <svg class="caret" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path
            d="M4 6l4 4 4-4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </div>
      <div class="layer" popover="manual" data-fp-part="layer">
        <div
          class="panel"
          id="${this.panelId}"
          part="panel"
          data-fp-part="panel"
          role="listbox"
          tabindex="-1"
          aria-multiselectable="${this.multiple ? "true" : "false"}"
          data-list="${list}"
          data-placement="${this.placement}"
        >
          <div class="panel-title" part="panel-title" data-fp-part="panel-title" hidden>
            <slot name="title" data-fp-part="title"></slot>
          </div>
          <div class="panel-items" part="panel-items">
            <slot data-fp-part="items"></slot>
          </div>
          <div class="empty" part="empty"><slot name="empty">No results</slot></div>
          <div class="pending" part="loading">
            <span class="pending-spinner" aria-hidden="true"></span>
            Loading
          </div>
        </div>
      </div>
      <p
        class="message"
        part="message"
        id="${this.messageId}"
        data-kind="${this.error ? "error" : this.help ? "help" : "none"}"
      >
        ${message}
      </p>
    `;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    const root = this.shadowRoot!;
    const panel = root.querySelector<HTMLDivElement>("[data-fp-part='panel']")!;
    const itemsSlot = root.querySelector<HTMLSlotElement>("[data-fp-part='items']")!;
    const titleSlot = root.querySelector<HTMLSlotElement>("[data-fp-part='title']")!;
    this.bindPanel(panel);
    this.bindItems(itemsSlot);
    this.bindTitle(titleSlot);
    this.bindHostListeners();
    if (this.label === "" && this.placeholder === "") {
      this.warnMissingAccessibleName();
    }
    this.refreshItems();
    this.initSelection();
    this.restoreValues = [...this.selectedValues];
    this.updateFormState(false);
  }

  /** Prepares component state before Elena updates the DOM. */
  override willUpdate(): void {
    this.setAttribute("data-shape", this.multiple ? "multi" : "single");
    if (!this.multiple && this.selectedValues.length > 1) {
      this.applyValues(this.selectedValues.slice(0, 1), { emitChange: false });
    }
    this.syncSelectionFromValue();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.syncHostState();
    this.syncFieldParts();
    this.reassertPanel();
    if (this.disabled && this.open) {
      this.open = false;
      return;
    }
    const panel = this.panelElement();
    if (this.open && !this.presented && panel) {
      this.presented = true;
      this.bindGlobalListeners();
      if (supportsPopover(panel)) {
        this.pour(panel).show();
      } else {
        this.layerElement(panel).setAttribute("data-open", "");
        this.positionPanel();
      }
      this.focusInitialOption();
      if (this.pendingTypeahead !== null) {
        const key = this.pendingTypeahead;
        this.pendingTypeahead = null;
        this.runTypeahead(key);
      }
      emit(this, "open", { detail: {} });
    } else if (!this.open && this.presented) {
      this.presented = false;
      this.unbindGlobalListeners();
      this.anchored?.hide();
      if (panel) this.layerElement(panel).removeAttribute("data-open");
      this.resetTypeahead();
      this.pendingTypeahead = null;
      emit(this, "close", { detail: {} });
    }
  }

  /** Chooses single-value or chip markup for the field. */
  private renderContent(): ReturnType<typeof html> {
    return this.multiple ? this.renderChips() : this.renderValue();
  }

  /** Updates field labels, messages and loading indicators. */
  private syncFieldParts(): void {
    if (!this.isConnected) return;
    const root = this.shadowRoot;
    const content = root?.querySelector(".content");
    const markup = String(this.renderContent());
    if (content && markup !== this.contentMarkup) {
      this.contentMarkup = markup;
      const held = root!.activeElement as HTMLElement | null;
      const value = held?.dataset.value;
      const index = [...content.querySelectorAll(".chip-remove")].indexOf(held!);
      content.innerHTML = markup;
      if (index >= 0) {
        const chips = [...content.querySelectorAll<HTMLElement>(".chip-remove")];
        const next =
          chips.find((chip) => chip.dataset.value === value) ??
          chips[Math.min(index, chips.length - 1)];
        (next ?? this.element)?.focus({ preventScroll: true });
      }
    }
    const spinner = { variant: "moon", tone: "accent", size: 16 } as const;
    this.labelInfo.sync(root?.querySelector(".info-slot"), this.info, this.label);
    this.triggerSpinner.sync(this.loading ? (root?.querySelector(".busy") ?? null) : null, spinner);
    this.panelSpinner.sync(
      this.loading && this.open ? (root?.querySelector(".pending-spinner") ?? null) : null,
      spinner,
    );
  }

  /** Restores panel attributes and position after a render. */
  private reassertPanel(): void {
    const panel = this.panelElement();
    if (!panel) return;
    if (supportsPopover(panel)) {
      this.layerElement(panel).setAttribute("popover", "manual");
    } else {
      this.layerElement(panel).removeAttribute("popover");
      this.layerElement(panel).toggleAttribute("data-open", this.open);
    }
    if (this.presented) {
      this.positionPanel();
    }
    const title = this.shadowRoot?.querySelector<HTMLElement>("[data-fp-part='panel-title']");
    if (title) {
      const titleSlot = this.shadowRoot?.querySelector<HTMLSlotElement>("slot[name='title']");
      title.toggleAttribute("hidden", (titleSlot?.assignedElements().length ?? 0) === 0);
    }
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resetTypeahead();
    this.triggerSpinner.dispose();
    this.panelSpinner.dispose();
    this.anchored?.dispose();
    this.anchored = null;
    if (this.presented) {
      this.presented = false;
      this.unbindGlobalListeners();
    }
  }

  /** Values of the currently selected options. */
  get values(): string[] {
    return [...this.selectedValues];
  }

  /** Option elements in the current selection. */
  get selectedOptions(): FpOption[] {
    return this.items.filter((option) => this.selectedValues.includes(option.value));
  }

  /** Opens the options panel. */
  openPanel(): void {
    if (this.disabled || this.open) return;
    this.open = true;
  }

  /** Closes the options panel. */
  closePanel(
    options: {
      /** Returns focus to the trigger. */
      refocus?: boolean;
    } = {},
  ): void {
    if (!this.open) return;
    this.open = false;
    if (options.refocus ?? true) {
      this.element?.focus({ preventScroll: true });
    }
  }

  /** Switches the options panel between open and closed. */
  togglePanel(): void {
    if (this.open) {
      this.closePanel();
    } else {
      this.openPanel();
    }
  }

  /** Checks form constraints and returns whether the control is valid. */
  checkValidity(): boolean {
    return checkValidity(this);
  }

  /** Checks constraints and asks the browser to present any validation error. */
  reportValidity(): boolean {
    return reportValidity(this);
  }

  /** Restores the initial field state when its form resets. */
  formResetCallback(): void {
    this.applyValues(this.restoreValues ?? [], { emitChange: false });
  }

  /** Applies the disabled state inherited from the form or fieldset. */
  formDisabledCallback(disabled: boolean): void {
    this.disabled = disabled;
  }

  /** Restores the value supplied by the browser after navigation or autofill. */
  formStateRestoreCallback(state: string | FormData): void {
    if (typeof state === "string") {
      this.applyValues(state === "" ? [] : state.split(","), { emitChange: false });
      return;
    }
    const values: string[] = [];
    for (const entry of state.entries()) {
      if (typeof entry[1] === "string") values.push(entry[1]);
    }
    this.applyValues(values, { emitChange: false });
  }

  /** Stores the listbox panel reference. */
  private bindPanel(panel: HTMLDivElement): void {
    this.panelRef = panel;
    if (!supportsPopover(panel)) this.layerElement(panel).removeAttribute("popover");
  }

  /** Resolves the panel’s overlay container. */
  private layerElement(panel: HTMLElement): HTMLElement {
    return panel.parentElement!;
  }

  /** Creates or reuses the anchored transition controller. */
  private pour(panel: HTMLDivElement): Anchored {
    return (this.anchored ??= new Anchored({
      host: this,
      layer: this.layerElement(panel),
      panel,
      trigger: this.element!,
      variant: "fall",
      corner: parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 22,
      gap: prefersReducedMotion() ? PANEL_MARGIN : POUR_GAP,
      placement: () => this.overlayPlacement(),
      fit: () => this.fitPanel(),
    }));
  }

  /** Resolves the requested panel placement. */
  private overlayPlacement(): OverlayPlacement {
    return isOverlayPlacement(this.placement) ? this.placement : "bottom-start";
  }

  /** Observes changes to the options slot. */
  private bindItems(slot: HTMLSlotElement): void {
    this.itemsSlotRef = slot;
    slot.addEventListener("slotchange", () => {
      this.refreshItems();
      this.syncOptionSelection();
      this.requestUpdate();
    });
  }

  /** Tracks the slotted panel heading. */
  private bindTitle(slot: HTMLSlotElement): void {
    const title = this.shadowRoot!.querySelector<HTMLElement>("[data-fp-part='panel-title']")!;
    const sync = () => {
      title.toggleAttribute("hidden", slot.assignedElements().length === 0);
    };
    slot.addEventListener("slotchange", sync);
    sync();
  }

  /** Attaches input handlers to the host. */
  private bindHostListeners(): void {
    this.addEventListener("keydown", (event) => this.handleKeydown(event));
    this.addEventListener("click", (event) => this.handleClick(event));
    this.addEventListener("focusout", (event) => this.handleFocusout(event));
  }

  /** Observes interactions and layout changes outside the host. */
  private bindGlobalListeners(): void {
    this.reposition = () => this.positionPanel();
    if (!supportsPopover(this.panelRef!)) {
      window.addEventListener("scroll", this.reposition, { capture: true, passive: true });
      window.addEventListener("resize", this.reposition, { passive: true });
    }
    {
      this.onDocumentPointerDown = (event: Event) => {
        if (!event.composedPath().includes(this)) {
          this.closePanel({ refocus: false });
        }
      };
      this.onDocumentKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && this.open) {
          event.preventDefault();
          this.closePanel();
        }
      };
      document.addEventListener("pointerdown", this.onDocumentPointerDown, true);
      document.addEventListener("keydown", this.onDocumentKeyDown, true);
    }
  }

  /** Removes document and viewport listeners. */
  private unbindGlobalListeners(): void {
    if (this.reposition) {
      window.removeEventListener("scroll", this.reposition, { capture: true });
      window.removeEventListener("resize", this.reposition);
      this.reposition = null;
    }
    if (this.onDocumentPointerDown && this.onDocumentKeyDown) {
      document.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
      document.removeEventListener("keydown", this.onDocumentKeyDown, true);
      this.onDocumentPointerDown = null;
      this.onDocumentKeyDown = null;
    }
  }

  /** Reads the current slotted options. */
  private refreshItems(): void {
    const slot = this.itemsSlotRef;
    if (!slot) return;
    this.items = slot
      .assignedElements({ flatten: true })
      .filter((el): el is FpOption => el instanceof FpOption && el.isItem());
  }

  /** Derives the initial selection from options and field values. */
  private initSelection(): void {
    if (this.items.length === 0 && this.value !== "") {
      this.selectedValues = [];
      this.syncSelectionFromValue(true);
      return;
    }
    if (this.value !== "") {
      this.applyValues(
        this.value.split(",").filter((value) => value !== ""),
        { emitChange: false },
      );
      return;
    }
    const marked = this.items.filter((option) => option.selected).map((option) => option.value);
    this.applyValues(this.multiple ? marked : marked.slice(0, 1), { emitChange: false });
  }

  /** Applies the host value to the selection. */
  private syncSelectionFromValue(force: boolean = false): void {
    const current = this.multiple ? this.selectedValues.join(",") : (this.selectedValues[0] ?? "");
    if (!force && current === this.value) return;
    const values = this.value === "" ? [] : this.value.split(",");
    this.selectedValues = this.multiple ? values : values.slice(0, 1);
    this.syncOptionSelection();
    this.updateFormState(false);
  }

  /** Updates selected values and optionally emits a change. */
  private applyValues(values: string[], options: { emitChange?: boolean } = {}): void {
    const available = new Set(this.items.map((option) => option.value));
    const valid = values.filter((value) => available.has(value));
    this.selectedValues = this.multiple ? valid : valid.slice(0, 1);
    this.syncOptionSelection();
    this.value = this.multiple ? this.selectedValues.join(",") : (this.selectedValues[0] ?? "");
    this.updateFormState(options.emitChange ?? false);
    this.requestUpdate();
  }

  /** Reflects selection on each option. */
  private syncOptionSelection(): void {
    const selected = new Set(this.selectedValues);
    for (const option of this.items) {
      option.selected = selected.has(option.value);
    }
  }

  /** Applies a user choice and optionally returns keyboard focus. */
  private selectOption(option: FpOption, options: { refocus?: boolean } = {}): void {
    if (option.disabled) return;
    if (this.multiple) {
      this.applyValues(
        this.selectedValues.includes(option.value)
          ? this.selectedValues.filter((value) => value !== option.value)
          : [...this.selectedValues, option.value],
        { emitChange: true },
      );
      return;
    }
    this.applyValues([option.value], { emitChange: true });
    this.closePanel({ refocus: options.refocus ?? true });
  }

  /** Updates the submitted form value and validation state. */
  private updateFormState(emitChange: boolean): void {
    if (this.multiple) {
      const formData = new FormData();
      const name = this.getAttribute("name") ?? "";
      for (const value of this.selectedValues) {
        formData.append(name, value);
      }
      setFormValue(this, formData);
    } else {
      setFormValue(this, this.selectedValues[0] ?? "");
    }
    this.syncValidity();
    if (emitChange) {
      emit(this, "change", {
        detail: { value: this.value, values: this.values, multiple: this.multiple },
      });
    }
  }

  /** Reflects required selection constraints in element internals. */
  private syncValidity(): void {
    const missing = this.required && this.selectedValues.length === 0;
    const message = this.error || (missing ? "Select an option." : "");
    setValidity(
      this,
      { valueMissing: missing, customError: this.error !== "" },
      message,
      this.element ?? undefined,
    );
  }

  /** Reflects control state on the host. */
  private syncHostState(): void {
    this.syncValidity();
    const state = this.open
      ? "open"
      : this.error !== ""
        ? "error"
        : this.selectedValues.length > 0
          ? "filled"
          : "default";
    this.setState(state);
    const flags: Record<string, boolean> = {
      open: this.open,
      filled: this.selectedValues.length > 0,
      error: this.error !== "",
      disabled: this.disabled,
    };
    const states = internals(this)?.states;
    if (!states) return;
    for (const [name, on] of Object.entries(flags)) {
      if (on) states.add(name);
      else states.delete(name);
    }
  }

  /** Finds the rendered listbox panel. */
  private panelElement(): HTMLDivElement | null {
    this.panelRef ??= this.shadowRoot?.querySelector("[data-fp-part='panel']") ?? null;
    return this.panelRef;
  }

  /** Sizes the panel to the available viewport space. */
  private fitPanel(): { field: DOMRect; margin: number } | null {
    const panel = this.panelElement();
    const field = this.element?.getBoundingClientRect();
    if (!panel || !field) return null;
    const margin = this.anchored?.options.gap ?? PANEL_MARGIN;
    panel.style.minWidth = `${Math.round(field.width)}px`;
    panel.style.maxHeight = "";
    const size = { width: panel.offsetWidth, height: panel.offsetHeight };
    const side = computeOverlayPosition(field, size, this.overlayPlacement(), {
      margin,
      padding: VIEWPORT_PADDING,
    }).placement;
    panel.style.maxHeight = `${Math.max(
      overlayAvailableHeight(field, side, { margin, padding: VIEWPORT_PADDING }),
      48,
    )}px`;
    panel.dataset.placement = side;
    return { field, margin };
  }

  /** Aligns the listbox with the field. */
  private positionPanel(): void {
    const panel = this.panelElement();
    if (!panel) return;
    const layer = this.layerElement(panel);
    if (this.anchored && supportsPopover(panel) && layer.matches(":popover-open")) {
      panel.dataset.placement = this.anchored.place();
      return;
    }
    const fitted = this.fitPanel();
    if (!fitted) return;
    const position = computeOverlayPosition(
      fitted.field,
      { width: panel.offsetWidth, height: panel.offsetHeight },
      this.overlayPlacement(),
      { margin: fitted.margin, padding: VIEWPORT_PADDING },
    );
    layer.style.left = `${position.left}px`;
    layer.style.top = `${position.top}px`;
    panel.dataset.placement = position.placement;
  }

  /** Moves focus into the newly opened listbox. */
  private focusInitialOption(): void {
    if (this.focusedOption()) return;
    const mode = this.pendingInitialFocus ?? "selected-first";
    this.pendingInitialFocus = null;
    const enabled = this.enabledItems();
    if (enabled.length === 0) return;
    if (mode === "first") {
      this.focusOption(enabled[0]!);
      return;
    }
    if (mode === "last") {
      this.focusOption(enabled[enabled.length - 1]!);
      return;
    }
    const selected = this.items.find((option) => option.selected && !option.disabled);
    this.focusOption(selected ?? enabled[0] ?? null);
  }

  /** Filters out disabled options, dividers and headings. */
  private enabledItems(): FpOption[] {
    return this.items.filter((option) => !option.disabled);
  }

  /** Focuses an option and brings it into view. */
  private focusOption(option: FpOption | null): void {
    for (const item of this.items) {
      item.tabIndex = -1;
    }
    if (!option) return;
    option.tabIndex = 0;
    if (this.anchored?.liquid) this.anchored.focus(option);
    else option.focus({ preventScroll: true });
    option.scrollIntoView({ block: "nearest" });
  }

  /** Returns the option that currently has focus. */
  private focusedOption(): FpOption | null {
    return this.items.find((option) => option.matches(":focus")) ?? null;
  }

  /** Navigates enabled options by offset or endpoint. */
  private moveFocus(delta: number | "first" | "last"): void {
    const items = this.enabledItems();
    if (items.length === 0) return;
    const current = this.focusedOption();
    let index: number;
    if (delta === "first") {
      index = 0;
    } else if (delta === "last") {
      index = items.length - 1;
    } else {
      const currentIndex = current ? items.indexOf(current) : -1;
      index = Math.min(Math.max(currentIndex + delta, 0), items.length - 1);
    }
    this.focusOption(items[index]!);
  }

  /** Finds the next option matching the typed prefix. */
  private runTypeahead(key: string): void {
    this.typeaheadString =
      key === "Backspace"
        ? this.typeaheadString.slice(0, -1)
        : this.typeaheadString + key.toLowerCase();
    window.clearTimeout(this.typeaheadTimer);
    this.typeaheadTimer = window.setTimeout(() => this.resetTypeahead(), TYPEAHEAD_RESET_MS);
    if (this.typeaheadString === "") return;
    const enabled = this.enabledItems();
    const match = nextTypeaheadMatch(
      enabled.map((option) => option.label),
      this.typeaheadString,
      this.focusedOption()?.label ?? null,
    );
    if (match === null) return;
    this.focusOption(enabled.find((item) => item.label === match) ?? null);
  }

  /** Clears the search prefix and its timeout. */
  private resetTypeahead(): void {
    this.typeaheadString = "";
    window.clearTimeout(this.typeaheadTimer);
  }

  /** Routes keyboard input to the field or listbox. */
  private handleKeydown(event: KeyboardEvent): void {
    if (this.disabled) return;
    const path = event.composedPath();
    const option = path.find((node): node is FpOption => node instanceof FpOption);
    if (option) {
      if (this.open) this.handleListboxKeydown(event, option);
      return;
    }
    if (this.element && path.includes(this.element)) {
      this.handleFieldKeydown(event);
    }
  }

  /** Handles opening and navigation from the field. */
  private handleFieldKeydown(event: KeyboardEvent): void {
    const key = event.key;
    const printable = key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (
      key === "ArrowDown" ||
      key === "ArrowUp" ||
      key === "Enter" ||
      key === " " ||
      key === "Spacebar"
    ) {
      event.preventDefault();
      if (!this.open) {
        this.pendingInitialFocus = key === "ArrowUp" ? "last" : "selected-first";
        this.openPanel();
      }
      return;
    }
    if (key === "Home" || key === "End") {
      event.preventDefault();
      if (!this.open) {
        this.pendingInitialFocus = key === "Home" ? "first" : "last";
        this.openPanel();
      }
      return;
    }
    if (key === "Escape" && this.open) {
      event.preventDefault();
      this.closePanel();
      return;
    }
    if (key === "Backspace" && this.multiple && this.selectedValues.length > 0) {
      event.preventDefault();
      this.applyValues(this.selectedValues.slice(0, -1), { emitChange: true });
      return;
    }
    if (printable) {
      event.preventDefault();
      if (!this.open) {
        this.pendingTypeahead = key;
        this.openPanel();
      } else {
        this.runTypeahead(key);
      }
    }
  }

  /** Handles selection and navigation within the listbox. */
  private handleListboxKeydown(event: KeyboardEvent, option: FpOption): void {
    const key = event.key;
    const printable =
      key.length === 1 && key !== " " && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (key === "ArrowDown") {
      event.preventDefault();
      this.moveFocus(1);
      return;
    }
    if (key === "ArrowUp") {
      event.preventDefault();
      if (event.altKey) {
        this.selectOption(option);
      } else {
        this.moveFocus(-1);
      }
      return;
    }
    if (key === "Home") {
      event.preventDefault();
      this.moveFocus("first");
      return;
    }
    if (key === "End") {
      event.preventDefault();
      this.moveFocus("last");
      return;
    }
    if (key === "PageDown") {
      event.preventDefault();
      this.moveFocus(PAGE_JUMP);
      return;
    }
    if (key === "PageUp") {
      event.preventDefault();
      this.moveFocus(-PAGE_JUMP);
      return;
    }
    if (key === "Enter" || key === " " || key === "Spacebar") {
      event.preventDefault();
      this.selectOption(option);
      return;
    }
    if (key === "Tab") {
      if (!this.multiple) {
        this.selectOption(option, { refocus: false });
      } else {
        this.closePanel({ refocus: false });
      }
      return;
    }
    if (key === "Escape") {
      event.preventDefault();
      this.closePanel();
      return;
    }
    if (key === "Backspace" || printable) {
      event.preventDefault();
      this.runTypeahead(key);
    }
  }

  /** Handles pointer activation of the field and its options. */
  private handleClick(event: MouseEvent): void {
    if (this.disabled) return;
    const path = event.composedPath();
    const chipRemove = path.find(
      (el) => el instanceof HTMLElement && (el as HTMLElement).dataset?.fpPart === "chip-remove",
    ) as HTMLElement | undefined;
    if (chipRemove) {
      const value = chipRemove.dataset.value ?? "";
      this.applyValues(
        this.selectedValues.filter((selected) => selected !== value),
        { emitChange: true },
      );
      return;
    }
    const onLabel = path.some((el) => el instanceof HTMLElement && el.dataset?.fpPart === "label");
    if (onLabel) {
      this.element?.focus();
      return;
    }
    const option = path.find((el): el is FpOption => el instanceof FpOption && el.isItem());
    if (option && this.open) {
      this.selectOption(option, { refocus: !this.multiple });
      return;
    }
    if (this.element && path.includes(this.element)) {
      this.togglePanel();
    }
  }

  /** Checks whether focus has left the control. */
  private handleFocusout(event: FocusEvent): void {
    if (!this.open) return;
    const next = event.relatedTarget;
    if (next === this) return;
    if (next instanceof Node && this.contains(next)) return;
    this.closePanel({ refocus: false });
  }

  /** Loading text or placeholder for an empty selection. */
  private get emptyText(): string {
    return this.loading ? "Loading" : this.placeholder;
  }

  /** Builds the label for a single selected value. */
  private renderValue(): ReturnType<typeof html> {
    const text = this.selectedOptions[0]?.label ?? "";
    if (text === "") {
      return html`<span class="placeholder" part="placeholder">${this.emptyText}</span>`;
    }
    return html`<span class="value" part="value">${text}</span>`;
  }

  /** Builds removable chips for the current selection. */
  private renderChips(): ReturnType<typeof html> {
    const options = this.selectedOptions;
    if (options.length === 0) {
      return html`<span class="chips" part="chips"
        ><span class="placeholder" part="placeholder">${this.emptyText}</span></span
      >`;
    }
    return html`<span class="chips" part="chips">
      ${options.map(
        (option) =>
          html` <span class="chip" part="chip">
            <span class="chip-label" part="chip-label">${option.label}</span>
            <button
              class="chip-remove"
              part="chip-remove"
              type="button"
              data-fp-part="chip-remove"
              data-value="${option.value}"
              aria-label="Remove ${option.label}"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M4.5 4.5l7 7M11.5 4.5l-7 7"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </span>`,
      )}
    </span>`;
  }
}

FpSelect.define();

/** Supported values of `FpSelect.size`. */
export type FpSelectSize = FpSelect["size"];
