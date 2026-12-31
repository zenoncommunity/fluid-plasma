/**
 * Registers `<fp-search-box>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconMagnifyingGlass } from "@znn/fp-icons/icons/magnifying-glass.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { SpinnerSlot } from "../runtime/motion/spinner-slot.ts";
import { FpInput } from "./input.ts";

FpIcon.provide([iconMagnifyingGlass, iconX]);

const NO_RESULTS = "no-results";

/**
 * A search field with a clear button. Fires `search` when cleared or when
 * Enter is pressed.
 *
 * @attr {boolean} no-results - Shows the "No results" panel below the field.
 * @attr {boolean} hide-label - Keeps the label for assistive technology and hides it on screen.
 * @event search - The query was submitted or cleared.
 */
export class FpSearchBox extends FpInput {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-search-box";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [...FpInput.props, "loading"];

  /** Host attributes that trigger attributeChangedCallback. */
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, NO_RESULTS];
  }

  /** Input type for the search control. */
  override type: string = "search";
  /** Hint displayed while the field is empty. */
  override placeholder: string = "Search";
  /** Swaps the clear button for a spinner while results load. @property */
  loading: boolean = false;

  #spinner = new SpinnerSlot();

  /** True while the "No results" panel shows. */
  get noResults(): boolean {
    return this.hasAttribute(NO_RESULTS);
  }

  /** Sets whether the search has returned no matches. */
  set noResults(value: boolean) {
    this.toggleAttribute(NO_RESULTS, value);
  }

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (name === NO_RESULTS) {
      if (oldValue !== newValue) this.requestUpdate();
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeydown);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeydown);
    this.#spinner.dispose();
  }

  /** Returns the accessible label for the inner control. */
  protected override accessibleLabel(): string {
    return super.accessibleLabel() || this.placeholder;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {}

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    super.updated();
    if (this.loading) this.control?.setAttribute("aria-busy", "true");
    else this.control?.removeAttribute("aria-busy");
    this.#spinner.sync(this.loading ? this.querySelector(".busy") : null, {
      variant: "moon",
      tone: "accent",
      size: 16,
    });
  }

  /** Clears the current search text. */
  clear(): void {
    this.value = "";
    this.dispatchEvent(new Event("input", { bubbles: true }));
    this.dispatchEvent(new Event("search", { bubbles: true }));
    this.control?.focus();
  }

  /** Builds the leading or trailing adornment when content is available. */
  protected override renderAffix(
    part: "leading" | "trailing",
    content: string,
  ): ReturnType<typeof html> | typeof nothing {
    if (part === "leading") return html`<fp-icon name="magnifying-glass"></fp-icon>`;
    return super.renderAffix(part, content);
  }

  /** Builds the trailing controls for the input. */
  protected override renderEnd(): ReturnType<typeof html> | typeof nothing {
    if (this.loading) return html`<span class="busy" aria-hidden="true"></span>`;
    return this.value && !this.disabled && !this.readonly
      ? html`<button type="button" class="clear" aria-label="Clear search">
          <fp-icon name="x"></fp-icon>
        </button>`
      : nothing;
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return html`
      ${super.render()}
      <p class="no-results" role="status">${this.noResults ? "No results" : ""}</p>
    `;
  }

  #onKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Enter" && event.target === this.control) {
      this.dispatchEvent(new Event("search", { bubbles: true }));
    }
  };

  #onClick = (event: Event): void => {
    if ((event.target as Element).closest("button.clear")) this.clear();
  };
}

FpSearchBox.define();
