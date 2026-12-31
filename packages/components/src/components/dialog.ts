/**
 * Registers `<fp-dialog>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { allowClose, Modal, type CloseReason } from "../runtime/modal.ts";
import { ensureDismiss, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconX]);

let dialogIds = 0;

/**
 * A modal dialog on a native `<dialog>`, with a title, a body and actions.
 * Escape, the scrim and the close button ask to close it, and focus returns to
 * what opened it. While `busy`, it cannot be dismissed.
 *
 * Anatomy from `08.05 Dialog` in `design/fluid-plasma.figcraft`.
 *
 * @event dialog-close - Fired before the dialog closes. `detail.reason`. Cancelable.
 * @slot - The body.
 * @slot actions - The buttons, such as `fp-button variant="nested"`.
 */
export class FpDialog extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-dialog";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["open", "inline", "heading", "size", "type", "busy", "error"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "actions"];

  /** Whether the dialog is showing. @property */
  open: boolean = false;
  /** Shows the panel in the page, without a modal or a scrim. @property */
  inline: boolean = false;
  /** Title and accessible name. @property */
  heading: string = "";
  /** 340, 440 or 600 pixels wide. @property */
  size: "s" | "m" | "l" = "m";
  /** `destructive` announces itself as an alert dialog. @property */
  type: "confirm" | "destructive" | "form" = "confirm";
  /** An action is running: dismissal is blocked. @property */
  busy: boolean = false;
  /** Why the last action failed. @property */
  error: string = "";

  #modal: Modal | null = null;
  #observer: MutationObserver | null = null;
  #id = `fp-dialog-${++dialogIds}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#modal?.disconnect();
    this.#modal = null;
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

  /** Closes the dialog, unless `dialog-close` is cancelled. */
  close(reason: CloseReason = "api"): void {
    if (!this.open || this.inline) return;
    if (this.busy && reason !== "api") return;
    if (!allowClose(this, "dialog-close", reason)) return;
    this.open = false;
    this.#sync();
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
    const titleId = `${this.#id}-title`;
    setAttr(dialog, "role", this.type === "destructive" ? "alertdialog" : null);
    setAttr(dialog, "aria-labelledby", titleId);
    setAttr(dialog, "aria-busy", this.busy ? "true" : null);

    const head = ensurePart(dialog, "div", "head");
    const title = ensurePart(head, "h2", "title");
    setAttr(title, "id", titleId);
    setText(title, this.heading);
    const close = ensureDismiss(head, "Close");
    setAttr(close, "disabled", this.busy ? "" : null);

    const body = ensurePart(dialog, "div", "body");
    let error = dialog.querySelector<HTMLElement>(':scope > [data-fp-part="error"]');
    if (this.error) {
      if (!error) {
        error = document.createElement("p");
        error.setAttribute("data-fp-part", "error");
        error.setAttribute("role", "alert");
        body.after(error);
      }
      setText(error, this.error);
    } else {
      removePart(dialog, "error");
    }
    const actions = ensurePart(dialog, "div", "actions");
    adoptChildren(this, (_, slot) => (slot === "actions" ? actions : body));
    actions.hidden = !actions.childElementCount;
    this.#observer?.takeRecords();

    if (this.inline) this.#modal.inline();
    else if (this.open) this.#modal.show();
    else {
      this.#modal.hide();
      if (dialog.open) dialog.close();
    }
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    const close = target.closest('[data-fp-part="close"]');
    if (close && close.closest("fp-dialog") === this) this.close("close");
  };
}

FpDialog.define();
