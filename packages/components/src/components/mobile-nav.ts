/**
 * Registers `<fp-mobile-nav>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";
import { FpSidebarItem } from "./sidebar.ts";

FpIcon.provide([iconX]);

FpSidebarItem.define();

/**
 * The navigation drawer of a small screen: the wordmark, a close button, rows,
 * sections that open and an optional action at the bottom.
 *
 * Rows are `fp-sidebar-item` elements. A section is a `details` element whose
 * `summary` is the section row. `open` shows the drawer as a modal over a
 * scrim. Escape, the close button, the scrim and any link close it. The close
 * button holds an `<fp-icon>`.
 *
 * Anatomy from `06.16 Mobile nav` in `design/fluid-plasma.figcraft`.
 *
 * @event nav-close - Fired when the reader closes the drawer.
 * @slot - `fp-sidebar-item` rows and `details` sections.
 * @slot brand - The wordmark, such as `brandSvg(zenonWordmark)` from `@znn/fp-icons/brand`.
 * @slot footer - An action pinned to the bottom.
 */
export class FpMobileNav extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-mobile-nav";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["open", "inline", "label"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "brand", "footer"];

  /** Whether the drawer is showing. @property */
  open: boolean = false;
  /** Shows the panel in the page, without a modal or a scrim. @property */
  inline: boolean = false;
  /** Accessible name of the drawer. @property */
  label: string = "Menu";

  #observer: MutationObserver | null = null;
  #modal = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#modal = false;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Opens the drawer. */
  show(): void {
    this.open = true;
  }

  /** Closes the drawer and reports it. */
  close(): void {
    if (!this.open || this.inline) return;
    this.open = false;
    this.#sync();
    emit(this, "nav-close");
  }

  #dialog(): HTMLDialogElement {
    let dialog = this.querySelector<HTMLDialogElement>(':scope > [data-fp-part="drawer"]');
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.setAttribute("data-fp-part", "drawer");
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        this.close();
      });
      dialog.addEventListener("close", () => {
        if (this.#modal && !dialog!.open) this.close();
      });
      this.prepend(dialog);
    }
    return dialog;
  }

  #part(dialog: HTMLElement, name: string): HTMLElement {
    let part = dialog.querySelector<HTMLElement>(`:scope > [data-fp-part="${name}"]`);
    if (!part) {
      part = document.createElement("div");
      part.setAttribute("data-fp-part", name);
      dialog.append(part);
    }
    return part;
  }

  #closeButton(head: HTMLElement): HTMLButtonElement {
    let button = head.querySelector<HTMLButtonElement>(':scope > [data-fp-part="close"]');
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.setAttribute("data-fp-part", "close");
      button.setAttribute("aria-label", "Close menu");
      const icon = document.createElement("fp-icon");
      icon.setAttribute("name", "x");
      button.append(icon);
      head.append(button);
    }
    return button;
  }

  #sync(): void {
    if (!this.isConnected) return;
    const dialog = this.#dialog();
    const head = this.#part(dialog, "head");
    const body = this.#part(dialog, "body");
    const footer = this.#part(dialog, "footer");
    const close = this.#closeButton(head);
    close.hidden = this.inline;

    for (const node of [...this.children]) {
      if (node === dialog) continue;
      const slot = node.getAttribute("slot");
      if (slot === "brand") head.prepend(node);
      else if (slot === "footer") footer.append(node);
      else body.append(node);
    }
    footer.hidden = footer.childElementCount === 0;

    if (!dialog.hasAttribute("aria-label") || dialog.dataset.label !== this.label) {
      dialog.dataset.label = this.label;
      setAttr(dialog, "aria-label", this.label);
    }
    this.#observer?.takeRecords();

    const modal = this.open && !this.inline;
    if (modal && !this.#modal) {
      if (dialog.open) dialog.close();
      this.#modal = true;
      dialog.showModal();
    } else if (!modal) {
      this.#modal = false;
      if (this.inline) {
        if (!dialog.open) dialog.setAttribute("open", "");
      } else if (dialog.open) {
        dialog.close();
      }
    }
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="close"]') || target.closest("a[href]")) {
      this.close();
      return;
    }
    if (!this.#modal || !target.matches('[data-fp-part="drawer"]')) return;
    const { clientX, clientY } = event as MouseEvent;
    const box = target.getBoundingClientRect();
    const inside =
      clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
    if (!inside) this.close();
  };
}

FpMobileNav.define();
