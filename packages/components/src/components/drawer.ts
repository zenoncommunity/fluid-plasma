/**
 * Registers `<fp-drawer>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import {
  createDragSpring,
  createVelocityTracker,
  type DragSpring,
  type VelocityTracker,
} from "../runtime/drag-spring.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { allowClose, Modal, type CloseReason } from "../runtime/modal.ts";
import { ensureDismiss, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconX]);

const DRAWER_OVERHANG = 16;
const DRAWER_SCRIM = 0.45;
const DRAG_IGNORES =
  "a[href], button, input, select, textarea, label, summary, [contenteditable], fp-button, fp-menu-item";

let drawerIds = 0;

/**
 * A sheet that slides in from a side, on the spike's drag spring. Drag it back
 * towards its edge to dismiss it: the pointer's speed carries into the spring.
 * Under reduced motion it appears and leaves at once.
 *
 * Anatomy from `08.06 Drawer` in `design/fluid-plasma.figcraft`.
 *
 * @event drawer-close - Fired before the drawer closes. `detail.reason`. Cancelable.
 * @slot - The body.
 * @slot actions - Buttons pinned to the bottom.
 */
export class FpDrawer extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-drawer";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["open", "inline", "side", "heading", "loading", "message"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "actions"];

  /** Whether the drawer is showing. @property */
  open: boolean = false;
  /** Shows the panel in the page, without a modal or a scrim. @property */
  inline: boolean = false;
  /** Edge it slides from. @property */
  side: "right" | "left" = "right";
  /** Title and accessible name. @property */
  heading: string = "";
  /** Shows placeholder lines instead of the body. @property */
  loading: boolean = false;
  /** Shown when the body is empty. @property */
  message: string = "Nothing selected";

  #modal: Modal | null = null;
  #observer: MutationObserver | null = null;
  #spring: DragSpring | null = null;
  #drag: { from: number; track: VelocityTracker; pointer: number } | null = null;
  #panelEl: HTMLElement | null = null;
  #scrimEl: HTMLElement | null = null;
  #goneSize = 0;
  #showing = false;
  #id = `fp-drawer-${++drawerIds}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.addEventListener("pointerup", this.#onPointerEnd);
    this.addEventListener("pointercancel", this.#onPointerEnd);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.removeEventListener("pointerup", this.#onPointerEnd);
    this.removeEventListener("pointercancel", this.#onPointerEnd);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#spring?.stop();
    this.#spring = null;
    this.#modal?.disconnect();
    this.#modal = null;
    this.#panelEl = null;
    this.#scrimEl = null;
    this.#goneSize = 0;
    this.#drag = null;
    this.#showing = false;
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

  /** Closes the drawer, unless `drawer-close` is cancelled. Returns whether it closed. */
  close(reason: CloseReason = "api", velocity?: number): boolean {
    if (!this.open || this.inline) return false;
    if (!allowClose(this, "drawer-close", reason)) return false;
    this.open = false;
    this.#sync(velocity);
    return true;
  }

  #panel(): HTMLElement | null {
    if (this.#panelEl?.isConnected) return this.#panelEl;
    return (this.#panelEl = this.querySelector<HTMLElement>(
      ':scope > dialog > [data-fp-part="panel"]',
    ));
  }

  #gone(measure = false): number {
    if (measure || !this.#goneSize) {
      this.#goneSize = (this.#panel()?.offsetWidth ?? 0) + DRAWER_OVERHANG;
    }
    return this.#goneSize;
  }

  #sign(): number {
    return this.side === "left" ? -1 : 1;
  }

  #place(x: number): void {
    const panel = this.#panelEl;
    const scrim = this.#scrimEl;
    if (!panel || !scrim) return;
    const gone = this.#gone();
    panel.style.transform = `translateX(${this.#sign() * Math.max(x, -6)}px)`;
    scrim.style.opacity = String(Math.min(1, Math.max(0, 1 - x / gone)) * DRAWER_SCRIM);
  }

  #sync(velocity?: number): void {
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
    setAttr(dialog, "aria-labelledby", titleId);
    const scrim = ensurePart(dialog, "div", "scrim");
    scrim.hidden = this.inline;
    this.#scrimEl = scrim;
    const panel = ensurePart(dialog, "div", "panel");
    this.#panelEl = panel;
    const head = ensurePart(panel, "div", "head");
    const title = ensurePart(head, "h2", "title");
    setAttr(title, "id", titleId);
    setText(title, this.heading);
    ensureDismiss(head, "Close").hidden = this.inline;
    const body = ensurePart(panel, "div", "body");
    const actions = ensurePart(panel, "div", "actions");
    adoptChildren(this, (_, slot) => (slot === "actions" ? actions : body));
    actions.hidden = !actions.childElementCount;
    body.hidden = this.loading;
    if (this.loading) {
      const bones = ensurePart(panel, "div", "loading");
      setAttr(bones, "role", "status");
      setAttr(bones, "aria-label", "Loading");
      for (const name of ["first", "second", "third", "fourth"]) ensurePart(bones, "span", name);
      if (bones.nextElementSibling !== actions) actions.before(bones);
    } else {
      removePart(panel, "loading");
    }
    const empty = !this.loading && !body.childNodes.length;
    if (empty) {
      const note = ensurePart(panel, "p", "empty");
      setText(note, this.message);
      if (note.nextElementSibling !== actions) actions.before(note);
    } else {
      removePart(panel, "empty");
    }
    this.#observer?.takeRecords();

    if (this.inline) {
      this.#spring?.stop();
      panel.style.transform = "";
      this.#showing = false;
      this.#modal.inline();
      return;
    }
    this.#spring ??= createDragSpring((x) => this.#place(x), 210, 25);
    if (this.open && !this.#showing) {
      this.#showing = true;
      const moving = this.#modal.shown;
      this.#modal.show();
      const gone = this.#gone(true);
      if (!moving) this.#spring.jump(gone);
      this.#spring.to(0, 0);
      head.querySelector<HTMLButtonElement>('[data-fp-part="close"]')?.focus();
    } else if (!this.open && this.#showing) {
      this.#showing = false;
      this.#spring.to(this.#gone(true), velocity, () => this.#modal?.hide());
    } else if (!this.open && !this.#modal.shown && dialog.open) {
      dialog.close();
    }
  }

  #onClick = (event: Event): void => {
    const close = (event.target as Element).closest('[data-fp-part="close"]');
    if (close && close.closest("fp-drawer") === this) this.close("close");
  };

  #onPointerDown = (event: PointerEvent): void => {
    const target = event.target as Element;
    const panel = this.#panel();
    if (event.button || this.inline || !this.open || !panel?.contains(target)) return;
    if (target.closest(DRAG_IGNORES) || !this.#spring) return;
    panel.setPointerCapture(event.pointerId);
    this.#gone(true);
    this.#drag = {
      from: this.#sign() * event.clientX - this.#spring.x,
      track: createVelocityTracker(),
      pointer: event.pointerId,
    };
    this.#spring.jump(this.#spring.x);
  };

  #onPointerMove = (event: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    const raw = this.#sign() * event.clientX - drag.from;
    const x = raw < 0 ? -Math.sqrt(-raw) : raw;
    drag.track.add(x);
    this.#spring?.jump(x);
  };

  #onPointerEnd = (event: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag || event.pointerId !== drag.pointer || !this.#spring) return;
    this.#drag = null;
    const speed = drag.track.speed();
    const stays = this.#spring.x + speed * 0.15 < this.#gone() / 2;
    if (stays || !this.close("swipe", speed)) this.#spring.to(0, speed);
  };
}

FpDrawer.define();
