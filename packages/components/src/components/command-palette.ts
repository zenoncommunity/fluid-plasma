/**
 * Registers `<fp-command-palette>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconMagnifyingGlass } from "@znn/fp-icons/icons/magnifying-glass.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { allowClose, Modal, type CloseReason } from "../runtime/modal.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpMenuItem, FpMenuLabel, menuItemLabel } from "./menu.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconMagnifyingGlass]);

FpMenuItem.define();
FpMenuLabel.define();
FpSpinner.define();

let paletteIds = 0;

/**
 * A search box over a list of commands, in a modal dialog. Typing filters,
 * arrows move, Enter picks and Escape closes.
 *
 * Commands are `fp-menu-item` elements and headings are `fp-menu-label`
 * elements. A `data-keywords` attribute adds words that also match.
 *
 * Anatomy from `05.06 Command palette` in `design/fluid-plasma.figcraft`.
 *
 * @event command-select - Fired when a command is picked. `detail.value`. Cancel it to stay open.
 * @event palette-close - Fired before the palette closes. `detail.reason`. Cancelable.
 * @slot - `fp-menu-item` and `fp-menu-label` elements.
 */
export class FpCommandPalette extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-command-palette";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["open", "inline", "loading", "label", "placeholder"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Whether the palette is showing. @property */
  open: boolean = false;
  /** Shows the panel in the page, without a modal. @property */
  inline: boolean = false;
  /** Shows placeholder rows while results load. @property */
  loading: boolean = false;
  /** Accessible name. @property */
  label: string = "Command palette";
  /** Hint in the empty search box. @property */
  placeholder: string = "Search or jump to";

  #modal: Modal | null = null;
  #observer: MutationObserver | null = null;
  #active: HTMLElement | null = null;
  #inputEl: HTMLInputElement | null = null;
  #optionsEl: HTMLElement | null = null;
  #id = `fp-command-palette-${++paletteIds}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.addEventListener("click", this.#onClick);
    this.addEventListener("input", this.#onInput);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("input", this.#onInput);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.#modal?.disconnect();
    this.#modal = null;
    this.#inputEl = null;
    this.#optionsEl = null;
    this.#active = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Opens the panel. */
  show(): void {
    this.open = true;
    this.#sync();
  }

  /** Closes the palette, unless `palette-close` is cancelled. */
  close(reason: CloseReason = "api"): void {
    if (!this.open || this.inline) return;
    if (!allowClose(this, "palette-close", reason)) return;
    this.open = false;
    this.#sync();
  }

  /** The text in the search box. */
  get query(): string {
    return this.#inputEl?.value ?? "";
  }

  /** Sets the text used to filter commands. */
  set query(value: string) {
    const input = this.#inputEl;
    if (!input) return;
    input.value = value;
    this.#filter(true);
  }

  #items(): FpMenuItem[] {
    const list = this.#optionsEl;
    if (!list) return [];
    const items: FpMenuItem[] = [];
    for (const child of list.children) {
      if (child.localName === "fp-menu-item") items.push(child as FpMenuItem);
    }
    return items;
  }

  #visible(items = this.#items()): FpMenuItem[] {
    return items.filter((item) => !item.hidden && !item.disabled);
  }

  #sync(): void {
    if (!this.isConnected) return;
    if (!this.#modal) {
      this.#modal = new Modal(this, {
        request: (reason) => this.close(reason),
        closed: () => (this.open = false),
      });
      this.#modal.connect();
    }
    const dialog = this.#modal.element;
    setAttr(dialog, "aria-label", this.label);
    const search = ensurePart(dialog, "div", "search");
    ensureGlyph(search, "glyph", "magnifying-glass");
    let input = search.querySelector("input");
    if (!input) {
      input = document.createElement("input");
      input.type = "text";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("role", "combobox");
      input.setAttribute("aria-autocomplete", "list");
      input.setAttribute("aria-expanded", "true");
      search.append(input);
    }
    this.#inputEl = input;
    const listId = `${this.#id}-list`;
    setAttr(input, "aria-controls", listId);
    setAttr(input, "aria-label", this.placeholder);
    setAttr(input, "placeholder", this.placeholder);
    setText(ensurePart(search, "kbd", "hint"), "Esc");

    const list = ensurePart(dialog, "div", "options");
    this.#optionsEl = list;
    setAttr(list, "id", listId);
    setAttr(list, "role", "listbox");
    setAttr(list, "aria-label", this.label);
    adoptChildren(this, () => list);
    for (const item of this.#items()) {
      if (!item.id) item.id = `${this.#id}-option-${++paletteIds}`;
      setAttr(item, "role", "option");
      if (!item.hasAttribute("aria-selected")) item.setAttribute("aria-selected", "false");
      item.removeAttribute("aria-checked");
    }

    let opened = false;
    if (this.inline) this.#modal.inline();
    else if (this.open) {
      if (this.#modal.show()) {
        opened = true;
        input.value = "";
      }
    } else {
      this.#modal.hide();
      if (dialog.open) dialog.close();
    }
    this.#filter(opened);
    if (opened) input.focus();
    this.#observer?.takeRecords();
  }

  #filter(reset: boolean): void {
    const dialog = this.#modal?.element;
    const list = this.#optionsEl;
    if (!dialog || !list) return;
    const items = this.#items();
    const needle = this.query.trim().toLowerCase();
    let anyVisible = false;
    for (const item of items) {
      const words = `${menuItemLabel(item)} ${item.dataset.keywords ?? ""}`.toLowerCase();
      const hidden = !words.includes(needle);
      if (item.hidden !== hidden) item.hidden = hidden;
      if (!hidden) anyVisible = true;
    }
    let heading: HTMLElement | null = null;
    for (const node of list.children as HTMLCollectionOf<HTMLElement>) {
      if (node.localName === "fp-menu-label") {
        node.hidden = true;
        heading = node;
      } else if (heading && node.localName === "fp-menu-item" && !node.hidden) {
        heading.hidden = false;
        heading = null;
      }
    }
    list.hidden = this.loading;

    if (this.loading && (this.open || this.inline)) {
      const bones = ensurePart(dialog, "div", "loading");
      setAttr(bones, "role", "status");
      setAttr(bones, "aria-label", "Loading results");
      ensurePart(bones, "span", "first");
      ensurePart(bones, "span", "second");
      const search = dialog.querySelector<HTMLElement>(':scope > [data-fp-part="search"]')!;
      const spinner = ensurePart(search, "fp-spinner" as "div", "spinner");
      setAttr(spinner, "size", "s");
      setAttr(spinner, "tone", "current");
    } else {
      removePart(dialog, "loading");
      dialog.querySelector('[data-fp-part="search"] > [data-fp-part="spinner"]')?.remove();
    }

    const none = !this.loading && !anyVisible;
    if (none) {
      const empty = ensurePart(dialog, "div", "empty");
      setAttr(empty, "role", "status");
      setText(empty, needle ? `No results for ${this.query.trim()}` : "No results");
    } else {
      removePart(dialog, "empty");
    }

    const visible = this.loading ? [] : this.#visible(items);
    const keep = !reset && this.#active && visible.includes(this.#active as FpMenuItem);
    const best =
      needle && visible.length > 1
        ? (visible.find((item) => menuItemLabel(item).toLowerCase() === needle) ??
          visible.find((item) => menuItemLabel(item).toLowerCase().startsWith(needle)) ??
          visible.find((item) => menuItemLabel(item).toLowerCase().includes(needle)) ??
          visible[0])
        : visible[0];
    this.#activate(keep ? this.#active : (best ?? null));
  }

  #activate(next: HTMLElement | null, reveal = true): void {
    const previous = this.#active;
    this.#active = next;
    if (previous && previous !== next) {
      previous.removeAttribute("data-active");
      setAttr(previous, "aria-selected", "false");
    }
    if (next) {
      next.setAttribute("data-active", "");
      setAttr(next, "aria-selected", "true");
    }
    const input = this.#inputEl;
    if (!input) return;
    setAttr(input, "aria-activedescendant", next?.id ?? null);
    if (next && reveal) this.#reveal(next);
  }

  /** Scrolls the list alone, so an inline palette never moves the page. */
  #reveal(row: HTMLElement): void {
    const list = row.parentElement!;
    const box = list.getBoundingClientRect();
    const { top, bottom } = row.getBoundingClientRect();
    if (top < box.top) list.scrollTop -= box.top - top;
    else if (bottom > box.bottom) list.scrollTop += bottom - box.bottom;
  }

  #pick(item: FpMenuItem): void {
    const value = item.value || menuItemLabel(item);
    if (!emit(this, "command-select", { detail: { value }, cancelable: true })) return;
    this.close("select");
  }

  #onInput = (event: Event): void => {
    if ((event.target as Element).closest('[data-fp-part="search"]')) this.#filter(true);
  };

  #onClick = (event: Event): void => {
    const item = (event.target as Element).closest<FpMenuItem>("fp-menu-item");
    if (item && !item.disabled) this.#pick(item);
  };

  #onPointerMove = (event: PointerEvent): void => {
    const item = (event.target as Element).closest<FpMenuItem>("fp-menu-item");
    if (item && !item.disabled && item !== this.#active) this.#activate(item, false);
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.target !== this.#inputEl) return;
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter") return;
    const visible = this.#visible();
    const index = visible.indexOf(this.#active as FpMenuItem);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const to = event.key === "ArrowDown" ? index + 1 : index - 1;
      this.#activate(visible[(to + visible.length) % visible.length] ?? null);
    } else if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      if (visible[index]) this.#pick(visible[index]);
    }
  };
}

FpCommandPalette.define();
