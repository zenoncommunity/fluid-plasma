/**
 * Registers `<fp-popover>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { Anchored, setTriggerState, triggerControl } from "../runtime/anchored.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { isOverlayPlacement, type OverlayPlacement } from "../runtime/overlay-position.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconX]);

const POINTER_PATH =
  "M0 0C5.4 0 7.4 2 8 4C8.5 5.3 7.3 6.1 7.3 7.3C7.3 8.8 8.5 10 10 10C11.5 10 12.7 8.8 12.7 7.3C12.7 6.1 11.5 5.3 12 4C12.6 2 14.6 0 20 0Z";
const SVG_NS = "http://www.w3.org/2000/svg";

let popoverIds = 0;

/**
 * A small panel anchored to its trigger. Above or below, it pours from the
 * trigger as a liquid drop that keeps one morphing bead on the move. Beside it,
 * or under reduced motion, a still drop points back at the trigger.
 *
 * Escape and a click outside close it and focus returns to the trigger.
 *
 * Anatomy from `08.03 Popover` in `design/fluid-plasma.figcraft`.
 *
 * @event popover-toggle - Fired when the panel opens or closes. `detail.open`.
 * @slot trigger - The control that opens the panel.
 * @slot - The panel content.
 */
export class FpPopover extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-popover";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["open", "heading", "label", "placement"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "trigger"];

  /** Whether the panel is showing. @property */
  open: boolean = false;
  /** Title of the panel, with a close button beside it. @property */
  heading: string = "";
  /** Accessible name when there is no heading. @property */
  label: string = "Details";
  /** Preferred side of the trigger. It flips when there is no room. @property */
  placement: OverlayPlacement = "bottom";

  /** Controller for panel positioning and transitions. */
  protected anchored: Anchored | null = null;
  /** Floating element containing the panel content. */
  protected panel: HTMLElement | null = null;

  #observer: MutationObserver | null = null;
  #wasOpen = false;
  #wantsFocus = false;
  #docListening = false;
  #timer = 0;
  #id = `fp-popover-${++popoverIds}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerover", this.#onPointerOver);
    this.addEventListener("pointerout", this.#onPointerOut);
    this.addEventListener("focusin", this.#onFocusIn);
    this.addEventListener("focusout", this.#onFocusOut);
    this.#observer = new MutationObserver(() => this.sync());
    this.#observer.observe(this, { childList: true });
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerover", this.#onPointerOver);
    this.removeEventListener("pointerout", this.#onPointerOut);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.removeEventListener("focusout", this.#onFocusOut);
    this.#setDocListeners(false);
    this.#observer?.disconnect();
    this.#observer = null;
    window.clearTimeout(this.#timer);
    this.anchored?.dispose();
    this.anchored = null;
    this.#wasOpen = false;
    this.#wantsFocus = false;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** Opens the panel. `focus` moves into it. */
  show(focus: boolean = false): void {
    window.clearTimeout(this.#timer);
    this.#wantsFocus = focus;
    if (this.open) {
      this.sync();
      return;
    }
    this.open = true;
    this.sync();
    emit(this, "popover-toggle", { detail: { open: true } });
  }

  /** Closes the panel, and returns focus to the trigger when asked. */
  hide(returnFocus: boolean = false): void {
    window.clearTimeout(this.#timer);
    if (!this.open) return;
    this.open = false;
    this.sync();
    if (returnFocus) this.#focusTrigger();
    emit(this, "popover-toggle", { detail: { open: false } });
  }

  /** Switches between the open and closed states. */
  toggle(): void {
    if (this.open) this.hide();
    else this.show();
  }

  /** Finds the element that activates this panel. */
  protected resolveTrigger(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > [slot="trigger"]');
  }

  /** Delays for opening on hover and focus. Null keeps the panel on click only. */
  protected hoverDelays(): {
    /** Delay before opening. */
    open: number;
    /** Delay before closing. */
    close: number;
  } | null {
    return null;
  }

  /** Returns the panel corner radius in pixels. */
  protected panelCorner(): number {
    return 20;
  }

  /** Returns the ARIA role for the panel. */
  protected panelRole(): string {
    return "dialog";
  }

  /** Whether the panel includes a close button. */
  protected closeable(): boolean {
    return this.heading !== "";
  }

  /** What a keyboard user lands on when the panel opens. */
  protected focusTarget(panel: HTMLElement): HTMLElement | null {
    return (
      panel.querySelector<HTMLElement>(
        '[data-fp-part="body"] :is(a[href], button, input, select, textarea, [tabindex])',
      ) ?? panel.querySelector<HTMLElement>('[data-fp-part="close"]')
    );
  }

  /** Builds the panel structure and returns the container for its content. */
  protected fill(panel: HTMLElement): Element {
    if (this.heading) {
      const head = ensurePart(panel, "div", "head");
      if (panel.firstElementChild !== head) panel.prepend(head);
      const title = ensurePart(head, "strong", "title");
      setAttr(title, "id", `${this.#id}-title`);
      setText(title, this.heading);
      if (this.closeable()) {
        const close = ensurePart(head, "button", "close");
        close.type = "button";
        setAttr(close, "aria-label", "Close");
        ensureGlyph(close, "glyph", "x");
      }
    } else {
      removePart(panel, "head");
    }
    return ensurePart(panel, "div", "body");
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const panel = this.#build();
    const body = this.fill(panel);
    adoptChildren(this, (_, slot) => (slot === "trigger" ? null : body));
    setAttr(panel, "role", this.panelRole());
    if (this.heading) {
      setAttr(panel, "aria-labelledby", `${this.#id}-title`);
      panel.removeAttribute("aria-label");
    } else {
      setAttr(panel, "aria-label", this.label);
      panel.removeAttribute("aria-labelledby");
    }

    const trigger = this.resolveTrigger();
    if (!trigger) return;
    if (this.panelRole() === "dialog") setTriggerState(trigger, "aria-haspopup", "dialog");
    setTriggerState(trigger, "aria-controls", panel.id);

    if (this.anchored && this.anchored.options.trigger !== trigger) {
      this.anchored.dispose();
      this.anchored = null;
      this.#wasOpen = false;
    }
    this.anchored ??= new Anchored({
      host: this,
      layer: panel.parentElement!,
      panel,
      trigger,
      variant: "fall",
      loop: true,
      corner: this.panelCorner(),
      gap: 15,
      placement: () => (isOverlayPlacement(this.placement) ? this.placement : "bottom"),
    });
    if (this.open && !this.#wasOpen) {
      this.#wasOpen = true;
      this.#setDocListeners(true);
      this.anchored.show();
    } else if (!this.open && this.#wasOpen) {
      this.#wasOpen = false;
      this.#setDocListeners(false);
      this.anchored.hide();
    } else if (this.open) {
      this.anchored.place();
    }
    setTriggerState(trigger, "aria-expanded", String(this.open));
    if (this.open && this.#wantsFocus) {
      this.#wantsFocus = false;
      this.anchored.focus(this.focusTarget(panel));
    }
    this.#observer?.takeRecords();
  }

  #setDocListeners(on: boolean): void {
    if (on === this.#docListening) return;
    this.#docListening = on;
    if (on) {
      document.addEventListener("pointerdown", this.#onOutside, true);
      if (this.hoverDelays()) document.addEventListener("keydown", this.#onDocumentKey);
    } else {
      document.removeEventListener("pointerdown", this.#onOutside, true);
      document.removeEventListener("keydown", this.#onDocumentKey);
    }
  }

  #build(): HTMLElement {
    let layer = this.querySelector<HTMLElement>(':scope > [data-fp-part="layer"]');
    if (!layer) {
      layer = document.createElement("div");
      layer.setAttribute("data-fp-part", "layer");
      layer.setAttribute("popover", "manual");
      const panel = document.createElement("div");
      panel.setAttribute("data-fp-part", "panel");
      panel.id = `${this.#id}-panel`;
      const pointer = document.createElementNS(SVG_NS, "svg");
      pointer.setAttribute("data-fp-part", "pointer");
      pointer.setAttribute("viewBox", "0 0 20 10");
      pointer.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", POINTER_PATH);
      pointer.append(path);
      layer.append(panel, pointer);
      this.append(layer);
    }
    this.panel = layer.querySelector<HTMLElement>(':scope > [data-fp-part="panel"]')!;
    return this.panel;
  }

  #focusTrigger(): void {
    const trigger = this.resolveTrigger();
    if (trigger) triggerControl(trigger).focus();
  }

  #inside(node: EventTarget | null): boolean {
    if (!(node instanceof Node)) return false;
    const trigger = this.resolveTrigger();
    const layer = this.panel?.parentElement;
    return Boolean(trigger?.contains(node) || layer?.contains(node));
  }

  #later(open: boolean, delay: number): void {
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => {
      if (!this.isConnected) return;
      if (open) this.show();
      else this.hide();
    }, delay);
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (this.heading && this.panel?.querySelector('[data-fp-part="close"]')?.contains(target)) {
      this.hide(true);
      return;
    }
    if (!this.resolveTrigger()?.contains(target)) return;
    const keyboard = (event as MouseEvent).detail === 0;
    if (this.open && !this.hoverDelays()) this.hide();
    else this.show(keyboard && !this.hoverDelays());
  };

  #onPointerOver = (event: PointerEvent): void => {
    const delays = this.hoverDelays();
    if (!delays || event.pointerType === "touch" || !this.#inside(event.target)) return;
    if (this.#inside(event.relatedTarget)) return;
    this.#later(true, this.open ? 0 : delays.open);
  };

  #onPointerOut = (event: PointerEvent): void => {
    const delays = this.hoverDelays();
    if (!delays || event.pointerType === "touch" || !this.#inside(event.target)) return;
    if (this.#inside(event.relatedTarget)) return;
    this.#later(false, delays.close);
  };

  #onFocusIn = (event: FocusEvent): void => {
    if (!this.hoverDelays() || !this.#inside(event.target)) return;
    if ((event.target as Element).matches(":focus-visible")) this.show();
  };

  #onFocusOut = (event: FocusEvent): void => {
    if (this.#inside(event.relatedTarget)) return;
    if (this.hoverDelays()) this.#later(false, 120);
    else if (event.relatedTarget && !this.contains(event.relatedTarget as Node)) this.hide();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !this.open || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    this.#focusTrigger();
    this.hide();
  };

  #onDocumentKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && this.open && this.hoverDelays() && !event.defaultPrevented) {
      this.hide();
    }
  };

  #onOutside = (event: Event): void => {
    if (this.open && !event.composedPath().includes(this)) this.hide();
  };
}

FpPopover.define();
