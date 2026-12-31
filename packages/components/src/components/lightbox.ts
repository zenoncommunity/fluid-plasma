/**
 * Registers `<fp-lightbox>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretLeft } from "@znn/fp-icons/icons/caret-left.ts";
import { iconCaretRight } from "@znn/fp-icons/icons/caret-right.ts";
import { iconMagnifyingGlassMinus } from "@znn/fp-icons/icons/magnifying-glass-minus.ts";
import { iconMagnifyingGlassPlus } from "@znn/fp-icons/icons/magnifying-glass-plus.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { allowClose, Modal, type CloseReason } from "../runtime/modal.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([
  iconCaretLeft,
  iconCaretRight,
  iconMagnifyingGlassMinus,
  iconMagnifyingGlassPlus,
  iconX,
]);

FpSpinner.define();

const PAN_STEP = 80;

/**
 * A viewer for one or more pictures over a dark backdrop. Arrows, Home and End
 * move between pictures, `+` and `-` zoom, and Escape closes. A zoomed picture
 * pans by dragging or with the arrows.
 *
 * Each child is a picture: an `img`, or a `figure` with an `img` and a
 * `figcaption`. `data-caption` on a child also sets its caption.
 *
 * Anatomy from `08.08 Lightbox` in `design/fluid-plasma.figcraft`.
 *
 * @event lightbox-change - Fired when another picture is shown. `detail.index`.
 * @event lightbox-close - Fired before the viewer closes. `detail.reason`. Cancelable.
 * @slot - The pictures.
 */
export class FpLightbox extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-lightbox";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["open", "inline", "index", "zoomed", "label"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Whether the viewer is showing. @property */
  open: boolean = false;
  /** Shows the viewer in the page, without a modal. @property */
  inline: boolean = false;
  /** Position of the picture on show, from 0. @property */
  index: number = 0;
  /** Whether the picture is magnified. @property */
  zoomed: boolean = false;
  /** Accessible name. @property */
  label: string = "Media viewer";

  #modal: Modal | null = null;
  #observer: MutationObserver | null = null;
  #pan: { x: number; y: number; pointer: number } | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.addEventListener("pointerup", this.#onPointerEnd);
    this.addEventListener("pointercancel", this.#onPointerEnd);
    this.addEventListener("load", this.#onLoad, true);
    this.addEventListener("error", this.#onLoad, true);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.removeEventListener("pointerup", this.#onPointerEnd);
    this.removeEventListener("pointercancel", this.#onPointerEnd);
    this.removeEventListener("load", this.#onLoad, true);
    this.removeEventListener("error", this.#onLoad, true);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#modal?.disconnect();
    this.#modal = null;
    this.#pan = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Opens the lightbox at the requested item. */
  show(index: number = this.index): void {
    this.index = index;
    this.open = true;
    this.#sync();
  }

  /** Closes the viewer, unless `lightbox-close` is cancelled. */
  close(reason: CloseReason = "api"): void {
    if (!this.open || this.inline) return;
    if (!allowClose(this, "lightbox-close", reason)) return;
    this.open = false;
    this.zoomed = false;
    this.#sync();
  }

  /** Shows the picture at `index`, clamped to the set. */
  go(index: number): void {
    const next = Math.min(Math.max(index, 0), Math.max(0, this.#pictures().length - 1));
    if (next === this.index) return;
    this.zoomed = false;
    this.index = next;
    this.#sync();
    emit(this, "lightbox-change", { detail: { index: next } });
  }

  #stage(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > dialog > [data-fp-part="stage"]');
  }

  #pictures(): HTMLElement[] {
    const stage = this.#stage();
    return stage ? ([...stage.children] as HTMLElement[]) : [];
  }

  #button(dialog: HTMLElement, part: string, label: string, icon: string): HTMLButtonElement {
    const button = ensurePart(dialog, "button", part);
    button.type = "button";
    setAttr(button, "aria-label", label);
    ensureGlyph(button, "glyph", icon);
    return button;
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
    const stage = ensurePart(dialog, "div", "stage");
    adoptChildren(this, () => stage);
    const pictures = this.#pictures();
    const count = pictures.length;
    const index = Math.min(Math.max(this.index, 0), Math.max(0, count - 1));
    pictures.forEach((picture, position) => {
      setAttr(picture, "data-current", position === index ? "" : null);
    });
    const current = pictures[index];

    const close = this.#button(dialog, "close", "Close", "x");
    close.hidden = this.inline;
    const zoom = this.#button(
      dialog,
      "zoom",
      this.zoomed ? "Zoom out" : "Zoom in",
      this.zoomed ? "magnifying-glass-minus" : "magnifying-glass-plus",
    );
    const previous = this.#button(dialog, "previous", "Previous picture", "caret-left");
    const next = this.#button(dialog, "next", "Next picture", "caret-right");
    const image = current?.matches("img") ? current : current?.querySelector("img");
    const loading = image instanceof HTMLImageElement && !image.complete;
    zoom.hidden = !current || loading;
    previous.hidden = this.zoomed || loading || index === 0;
    next.hidden = this.zoomed || loading || index >= count - 1;

    const caption =
      current?.getAttribute("data-caption") ??
      current?.querySelector("figcaption")?.textContent?.trim() ??
      "";
    const text = ensurePart(dialog, "p", "caption");
    setText(text, caption);
    text.hidden = this.zoomed || loading || !caption;
    const counter = ensurePart(dialog, "p", "count");
    setAttr(counter, "aria-live", "polite");
    setText(counter, `${index + 1} of ${count}`);
    counter.hidden = this.zoomed || loading || count < 2;

    if (loading && (this.open || this.inline)) {
      const spinner = ensurePart(dialog, "fp-spinner" as "div", "spinner");
      setAttr(spinner, "tone", "current");
      setAttr(spinner, "label", "Loading picture");
    } else {
      removePart(dialog, "spinner");
    }
    setAttr(this, "data-state", loading ? "loading" : this.zoomed ? "zoomed" : "ready");
    if (!this.zoomed && (stage.scrollLeft || stage.scrollTop)) stage.scrollTo(0, 0);
    this.#observer?.takeRecords();

    if (this.inline) this.#modal.inline();
    else if (this.open) {
      if (this.#modal.show()) close.focus();
    } else {
      this.#modal.hide();
      if (dialog.open) dialog.close();
    }
    const active = document.activeElement;
    if (this.#modal.shown && active instanceof HTMLButtonElement && active.hidden) close.focus();
  }

  #zoom(on: boolean): void {
    this.zoomed = on;
    this.#sync();
    const stage = this.#stage();
    if (on && stage) {
      stage.scrollTo(
        (stage.scrollWidth - stage.clientWidth) / 2,
        (stage.scrollHeight - stage.clientHeight) / 2,
      );
    }
  }

  #onLoad = (event: Event): void => {
    if ((event.target as Element).localName === "img") this.#sync();
  };

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLElement>("button[data-fp-part]");
    const part = button?.getAttribute("data-fp-part");
    if (part === "close") this.close("close");
    else if (part === "zoom") this.#zoom(!this.zoomed);
    else if (part === "previous") this.go(this.index - 1);
    else if (part === "next") this.go(this.index + 1);
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const stage = this.#stage();
    if (this.zoomed && event.key.startsWith("Arrow") && stage) {
      event.preventDefault();
      const x = { ArrowLeft: -PAN_STEP, ArrowRight: PAN_STEP }[event.key] ?? 0;
      const y = { ArrowUp: -PAN_STEP, ArrowDown: PAN_STEP }[event.key] ?? 0;
      stage.scrollBy(x, y);
      return;
    }
    let to: number | undefined;
    if (event.key === "ArrowLeft") to = this.index - 1;
    else if (event.key === "ArrowRight") to = this.index + 1;
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = (stage?.children.length ?? 0) - 1;
    if (to !== undefined) {
      event.preventDefault();
      this.go(to);
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      this.#zoom(true);
    } else if (event.key === "-") {
      event.preventDefault();
      this.#zoom(false);
    }
  };

  #onPointerDown = (event: PointerEvent): void => {
    const stage = this.#stage();
    if (!this.zoomed || event.button || event.pointerType === "touch" || !stage) return;
    if (!stage.contains(event.target as Node)) return;
    event.preventDefault();
    stage.setPointerCapture(event.pointerId);
    this.#pan = { x: event.clientX, y: event.clientY, pointer: event.pointerId };
  };

  #onPointerMove = (event: PointerEvent): void => {
    const pan = this.#pan;
    if (!pan || event.pointerId !== pan.pointer) return;
    this.#stage()?.scrollBy(pan.x - event.clientX, pan.y - event.clientY);
    pan.x = event.clientX;
    pan.y = event.clientY;
  };

  #onPointerEnd = (event: PointerEvent): void => {
    if (this.#pan?.pointer === event.pointerId) this.#pan = null;
  };
}

FpLightbox.define();
