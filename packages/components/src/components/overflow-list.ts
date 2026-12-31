/**
 * Registers `<fp-overflow-list>` and exports the corresponding element class.
 *
 * @module
 */

import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { computeOverlayPosition } from "../runtime/overlay-position.ts";
import { ensurePart, setAttr, setText } from "../runtime/parts.ts";

const OVERFLOW_GAP = 6;
const OVERFLOW_ITEMS = ":scope > :not([data-fp-part])";

let overflowSequence = 0;

/**
 * A single line of short items. Those that do not fit move behind a
 * "+N" button, named "N more", that opens them in a menu.
 *
 * Anatomy from `12.06 Overflow list` in `design/fluid-plasma.figcraft`.
 *
 * @event overflow-select - Fired when a hidden item is picked. `detail.value` is its text.
 * @slot - The items, one element each.
 */
export class FpOverflowList extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-overflow-list";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "max"];

  /** Accessible name. @property */
  label: string = "Items";
  /** Most items to keep in the line. 0 keeps all that fit. @property */
  max: number = 0;

  #resize: ResizeObserver | null = null;
  #mutation: MutationObserver | null = null;
  #menu: HTMLElement | null = null;
  #frame = 0;
  #lastWidth = -1;
  #menuId = `fp-overflow-${++overflowSequence}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.#resize = new ResizeObserver(() => {
      if (this.clientWidth !== this.#lastWidth) this.#queue();
    });
    this.#resize.observe(this);
    this.#mutation = new MutationObserver((records) => {
      const authored = records.some((record) => {
        if (record.target === this && record.type === "childList") {
          for (const node of record.addedNodes) {
            if (!(node instanceof Element) || !node.hasAttribute("data-fp-part")) return true;
          }
          for (const node of record.removedNodes) {
            if (!(node instanceof Element) || !node.hasAttribute("data-fp-part")) return true;
          }
          return false;
        }
        const el = record.target instanceof Element ? record.target : record.target.parentElement;
        const part = el?.closest("[data-fp-part]");
        return !part || !this.contains(part);
      });
      if (authored) this.#queue();
    });
    this.#mutation.observe(this, { childList: true, subtree: true, characterData: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.#resize?.disconnect();
    this.#resize = null;
    this.#mutation?.disconnect();
    this.#mutation = null;
    this.#menu?.removeEventListener("toggle", this.#onToggle);
    this.#menu = null;
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#lastWidth = -1;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#layout();
  }

  #items(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>(OVERFLOW_ITEMS)];
  }

  #queue(): void {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.#layout();
    });
  }

  #layout(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.label);
    const items = this.#items();
    const more = ensurePart(this, "button", "more");
    const menu = ensurePart(this, "div", "menu");
    more.type = "button";
    setAttr(more, "aria-haspopup", "menu");
    setAttr(more, "aria-controls", this.#menuId);
    if (!more.hasAttribute("aria-expanded")) more.setAttribute("aria-expanded", "false");
    setAttr(menu, "id", this.#menuId);
    setAttr(menu, "role", "menu");
    setAttr(menu, "aria-label", `More ${this.label.toLowerCase()}`);
    if (!menu.hasAttribute("popover")) menu.setAttribute("popover", "auto");
    if (this.#menu !== menu) {
      this.#menu?.removeEventListener("toggle", this.#onToggle);
      menu.addEventListener("toggle", this.#onToggle);
      this.#menu = menu;
    }
    for (const item of items) item.removeAttribute("data-overflowed");

    const widths = items.map((item) => item.getBoundingClientRect().width);
    const total = widths.reduce((sum, width) => sum + width + OVERFLOW_GAP, -OVERFLOW_GAP);
    const limit = this.max > 0 ? Math.min(this.max, items.length) : items.length;
    const room = this.clientWidth;
    this.#lastWidth = room;
    let shown = limit;
    if (limit < items.length || total > room) {
      more.hidden = false;
      setText(more, `+${items.length}`);
      let used = more.getBoundingClientRect().width;
      shown = 0;
      while (shown < limit && used + widths[shown]! + OVERFLOW_GAP <= room) {
        used += widths[shown]! + OVERFLOW_GAP;
        shown++;
      }
    }
    const hidden = items.slice(shown);
    for (const item of hidden) item.setAttribute("data-overflowed", "");
    more.hidden = hidden.length === 0;
    if (hidden.length) {
      setText(more, `+${hidden.length}`);
      setAttr(more, "aria-label", `${hidden.length} more`);
    }
    const labels = hidden.map((item) => item.textContent?.trim() ?? "");
    const current = [...menu.children].map((node) => node.textContent);
    if (labels.join("\n") !== current.join("\n")) {
      menu.replaceChildren(
        ...labels.map((label) => {
          const row = document.createElement("button");
          row.type = "button";
          row.setAttribute("role", "menuitem");
          row.textContent = label;
          return row;
        }),
      );
    }
    if (!hidden.length && menu.matches(":popover-open")) menu.hidePopover();
    this.#mutation?.takeRecords();
  }

  #place(menu: HTMLElement, more: HTMLElement): void {
    const position = computeOverlayPosition(
      more.getBoundingClientRect(),
      { width: menu.offsetWidth, height: menu.offsetHeight },
      getComputedStyle(this).direction === "rtl" ? "bottom-start" : "bottom-end",
      { margin: 8, padding: 8 },
    );
    menu.style.left = `${position.left}px`;
    menu.style.top = `${position.top}px`;
  }

  #onToggle = (event: Event): void => {
    const open = (event as ToggleEvent).newState === "open";
    const menu = event.target as HTMLElement;
    const more = this.querySelector<HTMLElement>(':scope > [data-fp-part="more"]');
    if (!more) return;
    more.setAttribute("aria-expanded", String(open));
    if (!open) return;
    this.#place(menu, more);
    menu.querySelector<HTMLElement>("button")?.focus();
  };

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    const menu = this.querySelector<HTMLElement>(':scope > [data-fp-part="menu"]');
    if (!menu) return;
    if (target.closest('[data-fp-part="more"]')) {
      menu.togglePopover();
      return;
    }
    const row = target.closest('[role="menuitem"]');
    if (!row || !menu.contains(row)) return;
    menu.hidePopover();
    this.querySelector<HTMLElement>(':scope > [data-fp-part="more"]')?.focus();
    emit(this, "overflow-select", { detail: { value: row.textContent ?? "" } });
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const row = (event.target as Element).closest<HTMLElement>('[role="menuitem"]');
    if (!row || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const rows = [...row.parentElement!.children] as HTMLElement[];
    const step = event.key === "ArrowUp" ? -1 : 1;
    let next = (rows.indexOf(row) + step + rows.length) % rows.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = rows.length - 1;
    rows[next]?.focus();
  };
}

FpOverflowList.define();
