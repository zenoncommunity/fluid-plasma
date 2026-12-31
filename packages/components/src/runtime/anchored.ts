import {
  mountDropPopover,
  type DropPopoverHandle,
  type DropPopoverVariant,
} from "./motion/drop-popover.ts";
import { getMotionSpeed, prefersReducedMotion } from "./motion/motion-env.ts";
import { computeOverlayPosition, type OverlayPlacement } from "./overlay-position.ts";

const RETRACT_MS = 900;
const VIEWPORT_GUTTER = 8;

/** Panel coordinates and placement relative to the trigger. */
export interface AnchoredPoint {
  /** Horizontal offset from the viewport’s left edge in pixels. */
  left: number;
  /** Vertical offset from the viewport’s top edge in pixels. */
  top: number;
  /** Resolved side and alignment for the panel. */
  placement: OverlayPlacement;
}

/** Configuration for anchored. */
export interface AnchoredOptions {
  /** Element that owns the floating panel. */
  host: HTMLElement;
  /** A `popover` element for the top layer, or the panel itself to stay in the page. */
  layer: HTMLElement;
  /** Floating element containing the panel content. */
  panel: HTMLElement;
  /** Element the panel follows. */
  trigger: HTMLElement;
  /** Visual treatment to render. */
  variant: DropPopoverVariant;
  /** Corner radius in CSS pixels. */
  corner: number;
  /** Enables looping panel motion. */
  loop?: boolean;
  /** Whether to animate a droplet as the panel closes. */
  blobExit?: boolean;
  /** Distance from the trigger in pixels. */
  gap: number;
  /** Reads the preferred placement before each layout. */
  placement: () => OverlayPlacement;
  /** Replaces the default anchoring to the trigger. Viewport coordinates. */
  position?: (size: {
    /** Width in local drawing units. */
    width: number;
    /** Height in local drawing units. */
    height: number;
  }) => AnchoredPoint;
  /** Sizes the panel just before each placement. */
  fit?: () => void;
}

/** A panel anchored to a trigger that pours out of it and retracts into it. */
export class Anchored {
  /** Configuration for positioning and animating the panel. */
  readonly options: AnchoredOptions;
  #drop: DropPopoverHandle | null = null;
  #open = false;
  #rest = 0;
  #frame = 0;
  #repositionFrame = 0;
  #listening = false;

  /** Creates a panel controller for the supplied elements. */
  constructor(options: AnchoredOptions) {
    this.options = options;
  }

  /** Whether the panel is currently open. */
  get isOpen(): boolean {
    return this.#open;
  }

  /** Whether the panel uses the WebGL animation. */
  get liquid(): boolean {
    return this.#drop?.mode === "webgl";
  }

  /** Opens the panel. */
  show(): void {
    const { host, layer, panel, trigger, variant, corner, loop, blobExit } = this.options;
    window.clearTimeout(this.#rest);
    this.#open = true;
    layer.setAttribute("data-shown", "");
    layer.removeAttribute("data-closing");
    const top = layer.hasAttribute("popover");
    if (top && !layer.matches(":popover-open")) layer.showPopover();
    const side = this.place();
    const vertical = side.startsWith("top") || side.startsWith("bottom");
    if (vertical && !prefersReducedMotion()) {
      this.#drop ??= mountDropPopover(trigger, panel, {
        variant,
        corner,
        loop: loop ?? false,
        blobExit: blobExit ?? false,
        wire: false,
        describing: variant !== "bud",
        container: top ? layer : host,
      });
      const liquid = String(this.#drop.mode === "webgl");
      layer.dataset.liquid = liquid;
      host.dataset.liquid = liquid;
      this.#drop.open();
    } else {
      this.#dispose();
    }
    this.#listen(true);
  }

  /** Closes the panel. */
  hide(immediate: boolean = false): void {
    if (!this.#open && !immediate) return;
    this.#open = false;
    window.clearTimeout(this.#rest);
    cancelAnimationFrame(this.#frame);
    this.#listen(false);
    this.options.layer.setAttribute("data-closing", "");
    this.#drop?.close();
    if (immediate || !this.liquid) this.#settle();
    else this.#rest = window.setTimeout(() => this.#settle(), RETRACT_MS / getMotionSpeed());
  }

  /** Recalculates the panel position relative to its trigger. */
  place(): OverlayPlacement {
    this.options.fit?.();
    const { host, layer, panel, trigger, gap, placement, position } = this.options;
    const size = { width: panel.offsetWidth, height: panel.offsetHeight };
    const point =
      position?.(size) ??
      computeOverlayPosition(trigger.getBoundingClientRect(), size, placement(), {
        margin: gap,
        padding: VIEWPORT_GUTTER,
      });
    let { left, top } = point;
    if (!layer.hasAttribute("popover")) {
      const frame = host.getBoundingClientRect();
      left -= frame.left + host.clientLeft;
      top -= frame.top + host.clientTop;
    }
    layer.style.left = `${left}px`;
    layer.style.top = `${top}px`;
    layer.dataset.side = point.placement.split("-")[0];
    this.#drop?.place();
    return point.placement;
  }

  /** Focuses `target` once the pouring panel can be seen. */
  focus(target: HTMLElement | undefined | null, tries: number = 90): void {
    cancelAnimationFrame(this.#frame);
    if (!target) return;
    if (getComputedStyle(target).visibility === "visible") target.focus({ preventScroll: true });
    else if (tries) this.#frame = requestAnimationFrame(() => this.focus(target, tries - 1));
  }

  /** Stops pending work and releases resources. */
  dispose(): void {
    this.#open = false;
    window.clearTimeout(this.#rest);
    cancelAnimationFrame(this.#frame);
    this.#listen(false);
    this.#settle();
  }

  #dispose(): void {
    this.#drop?.dispose();
    this.#drop = null;
    delete this.options.layer.dataset.liquid;
    delete this.options.host.dataset.liquid;
  }

  #settle(): void {
    const { layer } = this.options;
    this.#dispose();
    layer.removeAttribute("data-shown");
    layer.removeAttribute("data-closing");
    if (layer.isConnected && layer.matches("[popover]:popover-open")) layer.hidePopover?.();
  }

  #listen(on: boolean): void {
    if (on === this.#listening) return;
    this.#listening = on;
    if (on) {
      window.addEventListener("scroll", this.#reposition, { capture: true, passive: true });
      window.addEventListener("resize", this.#reposition, { passive: true });
    } else {
      cancelAnimationFrame(this.#repositionFrame);
      this.#repositionFrame = 0;
      window.removeEventListener("scroll", this.#reposition, { capture: true });
      window.removeEventListener("resize", this.#reposition);
    }
  }

  #reposition = (): void => {
    if (this.#repositionFrame) return;
    this.#repositionFrame = requestAnimationFrame(() => {
      this.#repositionFrame = 0;
      if (this.#open) this.place();
    });
  };
}

/** The native control behind a trigger, such as the button inside `fp-button`. */
export function triggerControl(trigger: HTMLElement): HTMLElement {
  if (trigger.matches("button, a[href], input")) return trigger;
  return trigger.querySelector<HTMLElement>("button, a[href], input") ?? trigger;
}

/** Writes ARIA state on the trigger and on the control it renders. */
export function setTriggerState(trigger: HTMLElement, name: string, value: string): void {
  for (const node of new Set([trigger, triggerControl(trigger)])) {
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }
}
