/**
 * Registers `<fp-bottom-sheet>` and exports the corresponding element class.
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
import { ensureDismiss, ensurePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconX]);

const SHEET_PEEK = 168;
const SHEET_SCRIM = 0.45;

let sheetIds = 0;

interface SheetDrag {
  from: number;
  start: number;
  moved: boolean;
  grip: boolean;
  pointer: number;
  track: VelocityTracker;
}

/**
 * A sheet that rises from the bottom on the spike's drag spring. Drag the grip
 * or the title to move between resting heights, or flick it down to dismiss.
 * The grip also takes arrow keys. Under reduced motion it moves at once.
 *
 * Anatomy from `08.07 Bottom sheet` in `design/fluid-plasma.figcraft`.
 *
 * @event sheet-close - Fired before the sheet closes. `detail.reason`. Cancelable.
 * @slot - The body.
 * @slot actions - Buttons pinned to the bottom.
 */
export class FpBottomSheet extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-bottom-sheet";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["open", "inline", "snap", "heading"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "actions"];

  /** Whether the sheet is showing. @property */
  open: boolean = false;
  /** Shows the panel in the page, without a modal or a scrim. @property */
  inline: boolean = false;
  /** Resting height when opened. `auto` fits the content. @property */
  snap: "peek" | "half" | "full" | "auto" = "half";
  /** Title and accessible name. @property */
  heading: string = "";

  #modal: Modal | null = null;
  #observer: MutationObserver | null = null;
  #spring: DragSpring | null = null;
  #drag: SheetDrag | null = null;
  #panelEl: HTMLElement | null = null;
  #scrimEl: HTMLElement | null = null;
  #goneSize = 0;
  #spanSize = 1;
  #showing = false;
  #rest = 0;
  #id = `fp-bottom-sheet-${++sheetIds}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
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
    this.removeEventListener("keydown", this.#onKeyDown);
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
    this.#spanSize = 1;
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

  /** Closes the sheet, unless `sheet-close` is cancelled. Returns whether it closed. */
  close(reason: CloseReason = "api", velocity?: number): boolean {
    if (!this.open || this.inline) return false;
    if (!allowClose(this, "sheet-close", reason)) return false;
    this.open = false;
    this.#sync(velocity);
    return true;
  }

  /** Distance in px between the sheet and its fully raised position. */
  get offset(): number {
    return this.#spring?.x ?? 0;
  }

  /** Springs to the fully raised or the resting height. */
  snapTo(to: "full" | "rest", velocity?: number): void {
    if (!this.#spring || !this.open) return;
    this.#rest = to === "full" ? 0 : this.#middle();
    this.#settle(velocity);
  }

  #panel(): HTMLElement | null {
    if (this.#panelEl?.isConnected) return this.#panelEl;
    return (this.#panelEl = this.querySelector<HTMLElement>(
      ':scope > dialog > [data-fp-part="panel"]',
    ));
  }

  #gone(): number {
    return this.#panel()?.offsetHeight ?? 0;
  }

  #measure(): { gone: number; middle: number; opening: number } {
    const gone = this.#gone();
    const frame = this.#modal?.element.clientHeight ?? window.innerHeight;
    let middle = 0;
    if (this.snap === "peek") middle = Math.max(0, gone - SHEET_PEEK);
    else if (this.snap !== "auto") middle = Math.max(0, gone - frame / 2);
    const opening = this.snap === "full" ? 0 : middle;
    this.#goneSize = gone;
    this.#spanSize = Math.max(1, gone - opening);
    return { gone, middle, opening };
  }

  #middle(): number {
    return this.#measure().middle;
  }

  #settle(velocity?: number): void {
    const panel = this.#panel();
    this.#spring?.to(this.#rest, velocity, () => {
      panel?.style.setProperty("--fp-sheet-offset", `${this.#rest}px`);
      if (panel) setAttr(panel, "data-detent", this.#rest === 0 ? "full" : "rest");
    });
  }

  #place(y: number): void {
    const panel = this.#panelEl;
    const scrim = this.#scrimEl;
    if (!panel || !scrim) return;
    if (!this.#goneSize) this.#measure();
    const gone = this.#goneSize;
    const span = this.#spanSize;
    panel.style.transform = `translateY(${Math.max(y, -14)}px)`;
    scrim.style.opacity = String(Math.min(1, Math.max(0, (gone - y) / span)) * SHEET_SCRIM);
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
    const grip = ensurePart(panel, "button", "grip");
    grip.type = "button";
    setAttr(grip, "aria-label", "Resize sheet");
    grip.hidden = this.inline;
    const head = ensurePart(panel, "div", "head");
    const title = ensurePart(head, "h2", "title");
    setAttr(title, "id", titleId);
    setText(title, this.heading);
    ensureDismiss(head, "Close").hidden = this.inline;
    const body = ensurePart(panel, "div", "body");
    const actions = ensurePart(panel, "div", "actions");
    adoptChildren(this, (_, slot) => (slot === "actions" ? actions : body));
    actions.hidden = !actions.childElementCount;
    this.#observer?.takeRecords();

    if (this.inline) {
      this.#spring?.stop();
      panel.style.transform = "";
      this.#showing = false;
      this.#modal.inline();
      return;
    }
    this.#spring ??= createDragSpring((y) => this.#place(y), 190, 24);
    if (this.open && !this.#showing) {
      this.#showing = true;
      const moving = this.#modal.shown;
      this.#modal.show();
      const { gone, opening } = this.#measure();
      if (!moving) this.#spring.jump(gone);
      this.#rest = opening;
      this.#settle(0);
      grip.focus();
    } else if (!this.open && this.#showing) {
      this.#showing = false;
      const { gone } = this.#measure();
      this.#spring.to(gone, velocity, () => this.#modal?.hide());
    } else if (!this.open && !this.#modal.shown && dialog.open) {
      dialog.close();
    }
  }

  #toggleHeight(): void {
    const middle = this.#middle();
    if (this.#rest === 0) {
      this.#rest = middle;
    } else {
      this.#rest = 0;
    }
    this.#settle(0);
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    const close = target.closest('[data-fp-part="close"]');
    if (close && close.closest("fp-bottom-sheet") === this) {
      this.close("close");
      return;
    }
    const grip = target.closest('[data-fp-part="grip"]');
    if (grip && grip.closest("fp-bottom-sheet") === this && (event as MouseEvent).detail === 0) {
      this.#toggleHeight();
    }
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (!(event.target as Element).matches('[data-fp-part="grip"]')) return;
    if (event.key === "ArrowUp") {
      event.preventDefault();
      this.snapTo("full");
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (this.#rest === 0 && this.#middle() > 0) this.snapTo("rest");
      else this.close("swipe");
    }
  };

  #onPointerDown = (event: PointerEvent): void => {
    const target = event.target as Element;
    const handle = target.closest<HTMLElement>('[data-fp-part="grip"], [data-fp-part="head"]');
    if (event.button || this.inline || !this.open || !handle || !this.#spring) return;
    if (handle.closest("fp-bottom-sheet") !== this || target.closest('[data-fp-part="close"]')) {
      return;
    }
    handle.setPointerCapture(event.pointerId);
    this.#measure();
    this.#drag = {
      from: event.clientY - this.#spring.x,
      start: event.clientY,
      moved: false,
      grip: handle.getAttribute("data-fp-part") === "grip",
      pointer: event.pointerId,
      track: createVelocityTracker(),
    };
    this.#spring.jump(this.#spring.x);
    this.#panel()?.setAttribute("data-held", "");
  };

  #onPointerMove = (event: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    let y = event.clientY - drag.from;
    if (y < 0) y = -Math.sqrt(-y) * 2;
    drag.moved ||= Math.abs(event.clientY - drag.start) > 4;
    drag.track.add(y);
    this.#spring?.jump(y);
  };

  #onPointerEnd = (event: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag || event.pointerId !== drag.pointer || !this.#spring) return;
    this.#drag = null;
    this.#panel()?.removeAttribute("data-held");
    if (!drag.moved) {
      if (drag.grip && event.type === "pointerup") this.#toggleHeight();
      else this.#settle(0);
      return;
    }
    const speed = drag.track.speed();
    const aim = this.#spring.x + speed * 0.18;
    const { gone, middle, opening } = this.#measure();
    const stops = [0, middle, gone];
    const near = stops.reduce((a, b) => (Math.abs(b - aim) < Math.abs(a - aim) ? b : a));
    if (near === gone && this.close("swipe", speed)) return;
    this.#rest = near === gone ? opening : near;
    this.#settle(speed);
  };
}

FpBottomSheet.define();
