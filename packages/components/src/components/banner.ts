/**
 * Registers `<fp-banner>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCheckCircle } from "@znn/fp-icons/icons/check-circle.ts";
import { iconInfo } from "@znn/fp-icons/icons/info.ts";
import { iconWarning } from "@znn/fp-icons/icons/warning.ts";
import { iconXCircle } from "@znn/fp-icons/icons/x-circle.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { getMotionSpeed, prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import {
  adoptSlot,
  ensureDismiss,
  ensureGlyph,
  ensurePart,
  orderParts,
  removePart,
  setAttr,
  setText,
} from "../runtime/parts.ts";

FpIcon.provide([iconCheckCircle, iconInfo, iconWarning, iconX, iconXCircle]);

const BANNER_GLYPHS = {
  info: "info",
  success: "check-circle",
  warning: "warning",
  error: "x-circle",
  neutral: "info",
} as const;

/**
 * A message that stays with the page until the condition changes. Errors and
 * warnings are alerts. Size `s` keeps the heading only.
 *
 * Anatomy from `09.01 Banner` in `design/fluid-plasma.figcraft`.
 *
 * @event banner-dismiss - Cancelable. Fired by the close button before the banner hides.
 * @slot action - One button, such as `<fp-button variant="outline" size="s">`.
 */
export class FpBanner extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-banner";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["status", "size", "heading", "description", "dismissible"];

  /** Severity of the message. @property */
  status: "info" | "success" | "warning" | "error" | "neutral" = "info";
  /** Height of the banner. @property */
  size: "m" | "s" = "m";
  /** The message in a few words. @property */
  heading: string = "";
  /** What it means or what to do. Shown at size `m`. @property */
  description: string = "";
  /** Adds a close button. @property */
  dismissible: boolean = false;

  #observer: MutationObserver | null = null;
  #fold: Animation | null = null;
  #close: Animation | null = null;
  #dismissed = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver((records) => {
      if (records.some((record) => record.type === "attributes")) this.#growBack();
      if (records.some((record) => record.type === "childList")) this.#build();
    });
    this.#observer.observe(this, { childList: true, attributeFilter: ["hidden"] });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#cancel();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  /**
   * Hides the banner unless `banner-dismiss` is cancelled. It folds away, and
   * grows back when `hidden` is removed.
   */
  dismiss(): boolean {
    if (!emit(this, "banner-dismiss", { cancelable: true })) return false;
    if (this.hidden) return true;
    const height = `${this.offsetHeight}px`;
    const open = { ...this.#frame(), height };
    const pulled = this.#cancel();
    const shut = { ...this.#shutFrame(), height };
    const gap = this.#gridGap();
    this.hidden = true;
    this.#dismissed = true;
    this.#animate(open, shut, gap && { ...gap, from: pulled ?? 0, to: -gap.size });
    return true;
  }

  #growBack(): void {
    if (this.hidden || !this.#dismissed) return;
    this.#dismissed = false;
    const from = this.#fold && this.#fold.playState !== "finished" ? this.#frame() : null;
    const pulled = this.#cancel();
    const height = `${this.offsetHeight}px`;
    const open = this.#frame();
    const gap = this.#gridGap();
    this.#animate(
      { ...(from ?? this.#shutFrame()), height },
      { ...open, height },
      gap && { ...gap, from: pulled ?? -gap.size, to: 0 },
    );
  }

  /** A grid row cannot shrink below zero, so its neighbour closes the gap. */
  #gridGap(): { next: HTMLElement; size: number } | null {
    const parent = this.parentElement && getComputedStyle(this.parentElement);
    const size = parent && parent.display.includes("grid") ? parseFloat(parent.rowGap) || 0 : 0;
    const next = this.nextElementSibling;
    if (!size || !(next instanceof HTMLElement)) return null;
    return next.offsetTop >= this.offsetTop + this.offsetHeight ? { next, size } : null;
  }

  #frame(): Keyframe {
    const style = getComputedStyle(this);
    return {
      display: style.display,
      clipPath: style.clipPath === "none" ? "inset(0 0 0% 0)" : style.clipPath,
      marginBottom: style.marginBottom,
      opacity: style.opacity,
    };
  }

  #shutFrame(): Keyframe {
    const parent = this.parentElement ? getComputedStyle(this.parentElement) : null;
    const gap = parent && parent.display.includes("flex") ? parseFloat(parent.rowGap) || 0 : 0;
    return {
      display: getComputedStyle(this).display,
      clipPath: "inset(0 0 100% 0)",
      marginBottom: `${-(this.offsetHeight + gap)}px`,
      opacity: "0",
    };
  }

  /** Stops both animations. Returns how far the neighbour was still pulled up. */
  #cancel(): number | null {
    this.#fold?.cancel();
    this.#fold = null;
    const close = this.#close;
    this.#close = null;
    if (!close || close.playState === "finished") return null;
    const next = (close.effect as KeyframeEffect).target as HTMLElement;
    const moved = parseFloat(getComputedStyle(next).marginTop);
    close.cancel();
    return moved - parseFloat(getComputedStyle(next).marginTop);
  }

  #animate(
    from: Keyframe,
    to: Keyframe,
    gap: { next: HTMLElement; from: number; to: number } | null,
  ): void {
    if (prefersReducedMotion()) return;
    const timing = {
      duration: 300 / getMotionSpeed(),
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    };
    const fold = this.animate([from, to], timing);
    fold.onfinish = () => {
      if (this.#fold === fold) this.#fold = null;
    };
    this.#fold = fold;
    if (!gap) return;
    this.#close = gap.next.animate([{ marginTop: `${gap.from}px` }, { marginTop: `${gap.to}px` }], {
      ...timing,
      composite: "add",
    });
  }

  #build(): void {
    if (!this.isConnected) return;
    const urgent = this.status === "error" || this.status === "warning";
    setAttr(this, "role", urgent ? "alert" : "status");
    ensureGlyph(this, "glyph", BANNER_GLYPHS[this.status] ?? "info");
    const copy = ensurePart(this, "div", "copy");
    setText(ensurePart(copy, "span", "heading"), this.heading);
    if (this.description && this.size !== "s") {
      setText(ensurePart(copy, "span", "description"), this.description);
    } else removePart(copy, "description");
    adoptSlot(this, this, "action");
    if (this.dismissible) ensureDismiss(this, "Dismiss");
    else removePart(this, "close");
    orderParts(this, ["glyph", "copy", "action", "close"]);
    const pending = this.#observer?.takeRecords();
    if (pending?.some((record) => record.type === "attributes")) this.#growBack();
  }

  #onClick = (event: Event): void => {
    const close = (event.target as Element).closest('[data-fp-part="close"]');
    if (close?.parentElement === this) this.dismiss();
  };
}

FpBanner.define();

/** Supported values of `FpBanner.status`. */
export type FpBannerStatus = FpBanner["status"];
/** Supported values of `FpBanner.size`. */
export type FpBannerSize = FpBanner["size"];
