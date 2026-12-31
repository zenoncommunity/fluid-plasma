/**
 * Registers `<fp-operation>` and `<fp-operation-list>` and exports the corresponding element classes.
 *
 * @module
 */

import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

const OPERATION_BONES = 4;

/**
 * One callable method and what it returns.
 *
 * Anatomy from `12.11 Operation` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the operation is activated.
 */
export class FpOperation extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-operation";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["method", "summary", "selected"];

  /** Name of the method. @property */
  method: string = "";
  /** One line on what it does. @property */
  summary: string = "";
  /** Marks the chosen operation. @property */
  selected: boolean = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #build(): void {
    if (!this.isConnected) return;
    if (!this.querySelector(':scope > [data-fp-part="control"]')) this.replaceChildren();
    const button = ensurePart(this, "button", "control");
    button.type = "button";
    setAttr(button, "aria-current", this.selected ? "true" : null);
    setText(ensurePart(button, "span", "method"), this.method);
    setText(ensurePart(button, "span", "summary"), this.summary);
  }
}

FpOperation.define();

/**
 * An ink panel of `fp-operation` rows. Any other child element is a group
 * heading. Up, Down, Home and End move between operations.
 *
 * Anatomy from `12.12 Operation list` in `design/fluid-plasma.figcraft`.
 *
 * @event operation-select - Fired when an operation is picked. `detail.value` is its method.
 * @slot - Headings and `fp-operation` elements.
 */
export class FpOperationList extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-operation-list";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "empty", "loading"];

  /** Accessible name. @property */
  label: string = "Operations";
  /** Message when there are no operations. @property */
  empty: string = "No methods match";
  /** Shows placeholder rows. @property */
  loading: boolean = false;

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #items(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>(":scope > fp-operation")];
  }

  #sync(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.label);
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    if (this.loading) {
      const bones = ensurePart(this, "div", "bones");
      setAttr(bones, "aria-hidden", "true");
      while (bones.childElementCount < OPERATION_BONES) {
        bones.append(document.createElement("span"));
      }
    } else removePart(this, "bones");
    if (!this.loading && !this.querySelector(":scope > fp-operation")) {
      setText(ensurePart(this, "div", "empty"), this.empty);
    } else removePart(this, "empty");
    this.#observer?.takeRecords();
  }

  #onClick = (event: Event): void => {
    const item = (event.target as Element).closest("fp-operation");
    if (!item) return;
    for (const other of this.#items()) other.toggleAttribute("selected", other === item);
    emit(item, "operation-select", { detail: { value: item.getAttribute("method") ?? "" } });
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const item = (event.target as Element).closest<HTMLElement>("fp-operation");
    if (!item || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = this.#items();
    let next = items.indexOf(item) + (event.key === "ArrowUp" ? -1 : 1);
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = items.length - 1;
    items[next]?.querySelector("button")?.focus();
  };
}

FpOperationList.define();
