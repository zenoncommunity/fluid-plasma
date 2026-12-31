/**
 * Registers `<fp-tooltip>` and exports the corresponding element class.
 *
 * @module
 */

import { html } from "@elenajs/core";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { mountDropPopover, type DropPopoverHandle } from "../runtime/motion/drop-popover.ts";
import { getMotionSpeed, prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import {
  computeOverlayPosition,
  isOverlayPlacement,
  type OverlayPlacement,
} from "../runtime/overlay-position.ts";

function supportsTipPopover(el: HTMLElement): boolean {
  return typeof el.showPopover === "function";
}

const TOOLTIP_MARGIN = 12;
const TIP_VIEWPORT_PADDING = 8;
const SKIP_DELAY_WINDOW_MS = 300;
const TIP_RETRACT_MS = 420;

let tooltipSequence = 0;
let lastHiddenAt = 0;

/**
 * A short description on hover or focus, on an ink bubble with a hanging drop
 * as its pointer. Below its trigger the bubble falls in as a liquid drop,
 * except under reduced motion.
 *
 * Anatomy from `08.01 Tooltip` in `design/fluid-plasma.figcraft`.
 */
export class FpTooltip extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-tooltip";
  /** Enables rendering into a shadow root. */
  static override shadow = "open" as const;
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "content",
    "placement",
    "trigger",
    "disabled",
    "open",
    "arrow",
  ];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "[data-fp-part='tooltip']";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["show", "hide"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "content"];

  /** Text of the tooltip. Use `slot="content"` for rich text. @property */
  content: string = "";
  /** Preferred side. It flips when there is no room. @property */
  placement: OverlayPlacement = "top";
  /** What opens it: `hover`, `focus` or both, separated by a space. @property */
  trigger: string = "hover focus";
  /** Keeps the tooltip closed. @property */
  disabled: boolean = false;
  /** Whether the tooltip shows. @property */
  open: boolean = false;
  /** Shows the pointer toward the trigger. @property */
  arrow: boolean = true;

  /** Wait before opening, in milliseconds. */
  openDelay: number = 150;
  /** Wait before closing, in milliseconds. */
  closeDelay: number = 0;

  private tipRef: HTMLDivElement | null = null;
  private triggerSlotRef: HTMLSlotElement | null = null;
  private presented = false;
  private showTimer = 0;
  private hideTimer = 0;
  private placeFrame = 0;
  private reposition: (() => void) | null = null;
  private onDocumentPointerDown: ((event: Event) => void) | null = null;
  private onDocumentKeyDown: ((event: KeyboardEvent) => void) | null = null;

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return html`
      <style>
        :host {
          display: inline-flex;
        }
        .tip {
          position: fixed;
          inset: auto;
          margin: 0;
          padding: 0;
          border: 0;
          background: transparent;
          overflow: visible;
          display: none;
          pointer-events: none;
        }
        .bubble {
          display: block;
          box-sizing: border-box;
          min-block-size: 2rem;
          max-inline-size: min(20rem, calc(100vw - 2rem));
          padding: 0.4375rem 0.75rem;
          border-radius: var(--fp-radius-s);
          corner-shape: var(--fp-corner-shape);
          outline: 1px solid transparent;
          background: var(--fp-ink);
          box-shadow: var(--fp-top-light);
          color: var(--fp-ink-text-strong);
          font-family: var(--fp-font-body);
          font-size: var(--fp-ui-fsize-caption);
          line-height: 1.5;
        }
        .tip[data-open],
        .tip:popover-open {
          display: block;
        }
        :host([hydrated]) .tip {
          transition:
            opacity var(--fp-motion-fast) var(--fp-motion-ease-out),
            translate var(--fp-motion-fast) var(--fp-motion-ease-out),
            display var(--fp-motion-fast) allow-discrete,
            overlay var(--fp-motion-fast) allow-discrete;
        }
        @starting-style {
          .tip:popover-open {
            opacity: 0;
            translate: 0 2px;
          }
        }
        .arrow {
          position: absolute;
          inline-size: 1.25rem;
          block-size: 0.625rem;
          overflow: visible;
          fill: var(--fp-ink);
        }
        .arrow .light {
          fill: none;
        }
        .tip[data-arrow="false"] .arrow,
        .tip[data-liquid="true"] .arrow {
          display: none;
        }
        .tip[data-liquid="true"] .bubble {
          box-shadow: none;
        }
        .tip[data-placement^="top"] .arrow {
          inset-block-start: calc(100% - 1px);
          inset-inline-start: calc(50% - 0.625rem);
        }
        .tip[data-placement^="bottom"] .arrow {
          inset-block-start: calc(1.5px - 0.625rem);
          inset-inline-start: calc(50% - 0.625rem);
          rotate: 180deg;
        }
        .tip[data-placement^="bottom"] .arrow .light {
          stroke: var(--fp-ink-rim);
          stroke-opacity: 0.35;
          stroke-width: 1;
        }
        .tip[data-placement^="left"] .arrow {
          inset-inline-start: calc(100% - 0.3125rem - 1px);
          inset-block-start: calc(50% - 0.3125rem);
          rotate: -90deg;
        }
        .tip[data-placement^="right"] .arrow {
          inset-inline-start: calc(1px - 0.9375rem);
          inset-block-start: calc(50% - 0.3125rem);
          rotate: 90deg;
        }
        .tip[data-placement="top-start"] .arrow,
        .tip[data-placement="bottom-start"] .arrow {
          inset-inline-start: 0.5rem;
        }
        .tip[data-placement="top-end"] .arrow,
        .tip[data-placement="bottom-end"] .arrow {
          inset-inline-start: calc(100% - 1.75rem);
        }
        .tip[data-placement="left-start"] .arrow,
        .tip[data-placement="right-start"] .arrow {
          inset-block-start: 0.6875rem;
        }
        .tip[data-placement="left-end"] .arrow,
        .tip[data-placement="right-end"] .arrow {
          inset-block-start: calc(100% - 1.3125rem);
        }
      </style>
      <slot data-fp-part="trigger-slot"></slot>
      <div
        class="tip"
        part="tip"
        popover="hint"
        data-fp-part="tooltip"
        tabindex="-1"
        aria-hidden="true"
        data-arrow="${this.arrow}"
        data-placement="${this.placement}"
      >
        <span class="bubble" part="bubble">
          <span class="body"><slot name="content">${this.content}</slot></span>
          <svg class="arrow" part="arrow" viewBox="0 0 20 10" aria-hidden="true">
            <path
              d="M0 0C5.4 0 7.4 2 8 4C8.5 5.3 7.3 6.1 7.3 7.3C7.3 8.8 8.5 10 10 10C11.5 10 12.7 8.8 12.7 7.3C12.7 6.1 11.5 5.3 12 4C12.6 2 14.6 0 20 0Z"
            />
            <path
              class="light"
              d="M0 0C5.4 0 7.4 2 8 4C8.5 5.3 7.3 6.1 7.3 7.3C7.3 8.8 8.5 10 10 10C11.5 10 12.7 8.8 12.7 7.3C12.7 6.1 11.5 5.3 12 4C12.6 2 14.6 0 20 0"
            />
          </svg>
        </span>
      </div>
    `;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    const root = this.shadowRoot!;
    const tip = root.querySelector<HTMLDivElement>("[data-fp-part='tooltip']")!;
    const triggerSlot = root.querySelector<HTMLSlotElement>("[data-fp-part='trigger-slot']")!;
    this.tipRef = tip;
    this.triggerSlotRef = triggerSlot;
    if (supportsTipPopover(tip)) {
      tip.setAttribute("popover", "hint");
    }
    tip.addEventListener("toggle", (event: Event) => {
      const toggle = event as ToggleEvent;
      if (toggle.newState === "closed" && this.presented) {
        this.open = false;
      }
    });
    triggerSlot.addEventListener("slotchange", () => this.bindTrigger());
    root
      .querySelector("slot[name='content']")
      ?.addEventListener("slotchange", () => this.syncDescription());
    this.bindTrigger();
    this.bindHostListeners();
    this.warnEmptyContent();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.reassertTip();
    this.syncDescription();
    if (this.disabled && this.open) {
      this.open = false;
      return;
    }
    const tip = this.tipRef;
    if (this.open && !this.presented && tip) {
      this.presented = true;
      window.clearTimeout(this.retractTimer);
      this.bindGlobalListeners();
      if (this.drop && tip.matches(":popover-open")) {
        this.positionTip();
        this.drop.open();
        emit(this, "show", { detail: {} });
        return;
      }
      if (supportsTipPopover(tip)) {
        tip.showPopover();
      } else {
        tip.setAttribute("data-open", "");
      }
      this.positionTip();
      this.mountDrop();
      emit(this, "show", { detail: {} });
    } else if (!this.open && this.presented) {
      this.presented = false;
      lastHiddenAt = Date.now();
      this.unbindGlobalListeners();
      if (this.drop?.mode === "webgl" && tip && !prefersReducedMotion()) {
        this.drop.close();
        this.retractTimer = window.setTimeout(
          () => this.finishHide(),
          TIP_RETRACT_MS / getMotionSpeed(),
        );
      } else {
        this.finishHide();
      }
      emit(this, "hide", { detail: {} });
    }
  }

  /** Restores tooltip visibility after rendering. */
  private reassertTip(): void {
    const tip = this.tipRef;
    if (!tip) return;
    if (supportsTipPopover(tip)) {
      if (tip.getAttribute("popover") !== "hint") tip.setAttribute("popover", "hint");
    } else {
      tip.toggleAttribute("data-open", this.open);
    }
    if (this.presented) {
      this.positionTip();
      this.drop?.place();
    }
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.clearTimers();
    window.clearTimeout(this.retractTimer);
    this.disposeDrop();
    if (this.presented) {
      this.presented = false;
      this.unbindGlobalListeners();
    }
  }

  /** Opens the tooltip. `immediate` skips the wait. */
  show(
    options: {
      /** Skips the delay when true. */
      immediate?: boolean;
    } = {},
  ): void {
    if (this.disabled || this.open) return;
    window.clearTimeout(this.hideTimer);
    window.clearTimeout(this.showTimer);
    const delay = options.immediate ? 0 : this.skipDelay() ? 0 : this.openDelay;
    if (delay === 0) {
      this.open = true;
      return;
    }
    this.showTimer = window.setTimeout(() => {
      if (!this.disabled && !this.open) this.open = true;
    }, delay);
  }

  /** Closes the tooltip. `immediate` skips the wait. */
  hide(
    options: {
      /** Skips the delay when true. */
      immediate?: boolean;
    } = {},
  ): void {
    this.clearTimers();
    const delay = options.immediate ? 0 : this.closeDelay;
    if (delay === 0) {
      if (this.open) this.open = false;
      return;
    }
    this.hideTimer = window.setTimeout(() => {
      if (this.open) this.open = false;
    }, delay);
  }

  /** Opens the tooltip when closed, and closes it when open. */
  toggle(): void {
    if (this.open) {
      this.hide({ immediate: true });
    } else {
      this.show({ immediate: true });
    }
  }

  /** Element that activates the tooltip. */
  get triggerElement(): HTMLElement | null {
    const assigned = this.triggerSlotRef?.assignedElements({ flatten: true }) ?? [];
    return assigned.find((el): el is HTMLElement => el instanceof HTMLElement) ?? null;
  }

  /** Checks whether another tooltip was hidden recently. */
  private skipDelay(): boolean {
    return Date.now() - lastHiddenAt < SKIP_DELAY_WINDOW_MS;
  }

  private description: HTMLSpanElement | null = null;
  private drop: DropPopoverHandle | null = null;
  private retractTimer = 0;

  /** Connects the tooltip to its assigned trigger. */
  private bindTrigger(): void {
    const trigger = this.triggerElement;
    if (!trigger) return;
    this.description ??= Object.assign(document.createElement("span"), {
      id: `fp-tooltip-${++tooltipSequence}`,
      hidden: true,
    });
    this.syncDescription();
    if (this.description.parentNode !== this) this.append(this.description);
    const focusable =
      trigger.querySelector<HTMLElement>("button, a[href], input, select, textarea, [tabindex]") ??
      trigger;
    focusable.setAttribute("aria-describedby", this.description.id);
  }

  /** Updates the trigger’s accessible description. */
  private syncDescription(): void {
    if (!this.description) return;
    const slot = this.shadowRoot?.querySelector<HTMLSlotElement>("slot[name='content']");
    const slotted = slot?.assignedNodes() ?? [];
    const text = slotted.length
      ? slotted
          .map((node) => node.textContent)
          .join("")
          .trim()
      : this.content;
    if (this.description.textContent !== text) this.description.textContent = text;
  }

  /** Initializes the animated tooltip transition. */
  private mountDrop(): void {
    this.disposeDrop();
    const tip = this.tipRef;
    const trigger = this.triggerElement;
    const bubble = tip?.querySelector<HTMLElement>(".bubble");
    if (!tip || !trigger || !bubble) return;
    const placement = tip.dataset.placement ?? "";
    const vertical = placement.startsWith("bottom") || placement.startsWith("top");
    if (!vertical || prefersReducedMotion()) return;
    this.drop = mountDropPopover(trigger, bubble, {
      variant: "fall",
      loop: true,
      wire: false,
      describing: true,
      container: tip,
      corner: 8,
    });
    tip.dataset.liquid = String(this.drop.mode === "webgl");
    this.drop.open();
  }

  /** Takes the bubble off screen once its drop has drawn back. */
  private finishHide(): void {
    this.disposeDrop();
    const tip = this.tipRef;
    if (!tip) return;
    if (!supportsTipPopover(tip)) tip.removeAttribute("data-open");
    else if (tip.matches(":popover-open")) tip.hidePopover();
  }

  /** Releases the tooltip transition controller. */
  private disposeDrop(): void {
    this.drop?.dispose();
    this.drop = null;
    if (this.tipRef) delete this.tipRef.dataset.liquid;
  }

  /** Warns when the tooltip has no descriptive text. */
  private warnEmptyContent(): void {
    const contentSlot = this.shadowRoot?.querySelector<HTMLSlotElement>("slot[name='content']");
    if (this.content === "" && (contentSlot?.assignedElements().length ?? 0) === 0) {
      this.warnMissingAccessibleName();
    }
  }

  /** Attaches input handlers to the host. */
  private bindHostListeners(): void {
    const on = (kind: string, act: () => void) => () => {
      if (this.trigger.split(" ").includes(kind)) act();
    };
    this.addEventListener(
      "pointerenter",
      on("hover", () => this.show()),
    );
    this.addEventListener(
      "pointerleave",
      on("hover", () => this.hide()),
    );
    this.addEventListener(
      "focusin",
      on("focus", () => this.show()),
    );
    this.addEventListener(
      "focusout",
      on("focus", () => this.hide({ immediate: true })),
    );
  }

  /** Observes interactions and layout changes outside the host. */
  private bindGlobalListeners(): void {
    this.reposition = () => {
      if (this.placeFrame) return;
      this.placeFrame = requestAnimationFrame(() => {
        this.placeFrame = 0;
        if (!this.presented) return;
        this.positionTip();
        this.drop?.place();
      });
    };
    window.addEventListener("scroll", this.reposition, { capture: true, passive: true });
    window.addEventListener("resize", this.reposition, { passive: true });
    const popoverMode = this.tipRef ? supportsTipPopover(this.tipRef) : false;
    if (!popoverMode) {
      this.onDocumentPointerDown = (event: Event) => {
        if (!event.composedPath().includes(this)) this.hide({ immediate: true });
      };
      document.addEventListener("pointerdown", this.onDocumentPointerDown, true);
    }
    this.onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && this.open) {
        event.preventDefault();
        this.hide({ immediate: true });
      }
    };
    document.addEventListener("keydown", this.onDocumentKeyDown, true);
  }

  /** Removes document and viewport listeners. */
  private unbindGlobalListeners(): void {
    if (this.placeFrame) {
      cancelAnimationFrame(this.placeFrame);
      this.placeFrame = 0;
    }
    if (this.reposition) {
      window.removeEventListener("scroll", this.reposition, { capture: true });
      window.removeEventListener("resize", this.reposition);
      this.reposition = null;
    }
    if (this.onDocumentPointerDown) {
      document.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
      this.onDocumentPointerDown = null;
    }
    if (this.onDocumentKeyDown) {
      document.removeEventListener("keydown", this.onDocumentKeyDown, true);
      this.onDocumentKeyDown = null;
    }
  }

  /** Aligns the tooltip with its trigger. */
  private positionTip(): void {
    const tip = this.tipRef;
    const trigger = this.triggerElement;
    if (!tip || !trigger) return;
    const triggerRect = trigger.getBoundingClientRect();
    const placement = isOverlayPlacement(this.placement) ? this.placement : "top";
    const position = computeOverlayPosition(
      triggerRect,
      { width: tip.offsetWidth, height: tip.offsetHeight },
      placement,
      { margin: TOOLTIP_MARGIN, padding: TIP_VIEWPORT_PADDING },
    );
    tip.style.left = `${position.left}px`;
    tip.style.top = `${position.top}px`;
    tip.dataset.placement = position.placement;
  }

  /** Cancels scheduled visibility changes. */
  private clearTimers(): void {
    window.clearTimeout(this.showTimer);
    window.clearTimeout(this.hideTimer);
  }
}

FpTooltip.define();
