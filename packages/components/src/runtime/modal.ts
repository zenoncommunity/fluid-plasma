import { emit } from "./events.ts";

/** Action that caused a modal to close. */
export type CloseReason = "api" | "backdrop" | "close" | "escape" | "select" | "swipe";

export interface ModalOptions {
  /** The reader asked to close: Escape, the scrim or a back gesture. */
  request(reason: CloseReason): void;
  /** The browser closed the dialog by itself. */
  closed(): void;
}

/** Emits a cancelable close event and reports whether closing may go ahead. */
export function allowClose(host: HTMLElement, name: string, reason: CloseReason): boolean {
  return emit(host, name, { cancelable: true, detail: { reason } });
}

/** A native `<dialog>` part: modal or inline, with focus returned to its opener. */
export class Modal {
  readonly element: HTMLDialogElement;
  #modal = false;
  #opener: HTMLElement | null = null;
  #options: ModalOptions;
  #host: HTMLElement;

  constructor(host: HTMLElement, options: ModalOptions) {
    this.#host = host;
    this.#options = options;
    let dialog = host.querySelector<HTMLDialogElement>(':scope > dialog[data-fp-part="dialog"]');
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.setAttribute("data-fp-part", "dialog");
      host.append(dialog);
    }
    this.element = dialog;
  }

  get shown(): boolean {
    return this.#modal;
  }

  connect(): void {
    this.element.addEventListener("cancel", this.#onCancel);
    this.element.addEventListener("close", this.#onClose);
    this.element.addEventListener("keydown", this.#onKeyDown);
    this.element.addEventListener("click", this.#onClick);
  }

  disconnect(): void {
    this.element.removeEventListener("cancel", this.#onCancel);
    this.element.removeEventListener("close", this.#onClose);
    this.element.removeEventListener("keydown", this.#onKeyDown);
    this.element.removeEventListener("click", this.#onClick);
    this.#modal = false;
  }

  /** Returns true when this call opened the modal. */
  show(): boolean {
    if (this.#modal || !this.element.isConnected) return false;
    const active = document.activeElement;
    this.#opener = active instanceof HTMLElement && active !== document.body ? active : null;
    if (this.element.open) this.element.close();
    this.#modal = true;
    this.element.showModal();
    return true;
  }

  hide(): void {
    if (!this.#modal) return;
    const active = document.activeElement;
    const held = !active || active === document.body || this.#host.contains(active);
    this.#modal = false;
    this.element.close();
    if (held && this.#opener?.isConnected) this.#opener.focus();
    this.#opener = null;
  }

  inline(): void {
    if (this.#modal) this.hide();
    if (!this.element.open) this.element.setAttribute("open", "");
  }

  #onCancel = (event: Event): void => {
    if (event.target !== this.element) return;
    event.preventDefault();
    this.#options.request("escape");
  };

  #onClose = (event: Event): void => {
    if (event.target !== this.element || !this.#modal || this.element.open) return;
    this.#modal = false;
    this.#options.closed();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.defaultPrevented || !this.#modal) return;
    event.preventDefault();
    event.stopPropagation();
    this.#options.request("escape");
  };

  #onClick = (event: MouseEvent): void => {
    if (!this.#modal) return;
    const target = event.target as Element;
    if (target.getAttribute("data-fp-part") === "scrim" && target.parentElement === this.element) {
      this.#options.request("backdrop");
      return;
    }
    if (target !== this.element || event.detail === 0) return;
    const box = this.element.getBoundingClientRect();
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    if (!inside) this.#options.request("backdrop");
  };
}
