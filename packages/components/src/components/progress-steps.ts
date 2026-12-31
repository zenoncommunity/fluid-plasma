/**
 * Registers `<fp-step>` and `<fp-progress-steps>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretLeft } from "@znn/fp-icons/icons/caret-left.ts";
import { iconCaretRight } from "@znn/fp-icons/icons/caret-right.ts";
import { iconCheckCircle } from "@znn/fp-icons/icons/check-circle.ts";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconWarningCircle } from "@znn/fp-icons/icons/warning-circle.ts";
import { iconXCircle } from "@znn/fp-icons/icons/x-circle.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import {
  adoptSlot,
  ensureGlyph,
  ensurePart,
  removePart,
  setAttr,
  setText,
} from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([
  iconCaretLeft,
  iconCaretRight,
  iconCheck,
  iconCheckCircle,
  iconWarningCircle,
  iconX,
  iconXCircle,
]);

FpSpinner.define();

const STEP_SPOKEN: Record<string, string> = {
  done: "done",
  failed: "failed",
};

let stepSequence = 0;

const STATUS_SPOKEN: Record<string, string> = {
  success: "completed",
  warning: "warning",
  error: "error",
};

const STATUS_GLYPHS: Record<string, string> = {
  success: "check-circle",
  warning: "warning-circle",
  error: "x-circle",
};

const SVG_NS = "http://www.w3.org/2000/svg";
const OT_ARRIVAL_H = 0.5;
const OT_ARRIVAL_V = 0.3;
const OT_RAIL_SHARE = 0.25;

function scaleTime(factor: number): string {
  if (factor <= 0) return "0ms";
  if (factor === 1) return "var(--fp-motion-slow, 320ms)";
  return `calc(var(--fp-motion-slow, 320ms) * ${Number(factor.toFixed(4))})`;
}

function createCurrentBlob(): HTMLElement {
  const blob = document.createElement("fp-spinner");
  blob.setAttribute("data-fp-part", "blob");
  blob.setAttribute("variant", "droplet");
  blob.setAttribute("size", "s");
  blob.setAttribute("tone", "current");
  blob.setAttribute("aria-hidden", "true");
  return blob;
}

interface LiquidEdge {
  pos: number;
  v: number;
  to: number;
  k: number;
  d: number;
}

interface StepLiquidHandle {
  move(
    axis: "horizontal" | "vertical",
    start: number,
    end: number,
    cross: number,
    radius: number,
  ): void;
  jump(
    axis: "horizontal" | "vertical",
    start: number,
    end: number,
    cross: number,
    radius: number,
  ): void;
  follow(
    axis: "horizontal" | "vertical",
    start: number,
    end: number,
    cross: number,
    radius: number,
  ): void;
  setTone(tone: "current" | "done" | "failed"): void;
  dispose(): void;
}

function mountStepLiquid(host: HTMLElement): StepLiquidHandle {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("data-fp-part", "liquid");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  svg.append(path);
  host.append(svg);

  const edges: [LiquidEdge, LiquidEdge] = [
    { pos: 0, v: 0, to: 0, k: 200, d: 22 },
    { pos: 0, v: 0, to: 0, k: 200, d: 22 },
  ];
  let axis: "horizontal" | "vertical" = "horizontal";
  let cross = 0;
  let radius = 3;
  let frame = 0;
  let last = 0;

  const paint = (): void => {
    const [a, b] = edges;
    const span = Math.max(48, Math.abs(b.to - a.to) * 1.4);
    const stretch = Math.min(Math.abs(b.pos - a.pos) / span, 1);
    const r = Math.max(1.5, radius * (1 - 0.22 * stretch));
    const lo = Math.min(a.pos, b.pos);
    const hi = Math.max(a.pos, b.pos);
    if (axis === "horizontal") {
      const top = cross - r;
      const low = cross + r;
      const x0 = lo + r;
      const x1 = Math.max(x0, hi - r);
      path.setAttribute(
        "d",
        `M${x0} ${top}L${x1} ${top}A${r} ${r} 0 0 1 ${x1} ${low}L${x0} ${low}A${r} ${r} 0 0 1 ${x0} ${top}Z`,
      );
      return;
    }
    const left = cross - r;
    const right = cross + r;
    const y0 = lo + r;
    const y1 = Math.max(y0, hi - r);
    path.setAttribute(
      "d",
      `M${left} ${y0}A${r} ${r} 0 0 1 ${right} ${y0}L${right} ${y1}A${r} ${r} 0 0 1 ${left} ${y1}Z`,
    );
  };

  const step = (now: number): void => {
    const dt = Math.min((now - last) / 1000, 0.032);
    last = now;
    let still = true;
    for (const edge of edges) {
      edge.v += (edge.k * (edge.to - edge.pos) - edge.d * edge.v) * dt;
      edge.pos += edge.v * dt;
      if (Math.abs(edge.to - edge.pos) > 0.25 || Math.abs(edge.v) > 2) still = false;
    }
    if (still) for (const edge of edges) Object.assign(edge, { pos: edge.to, v: 0 });
    paint();
    frame = still ? 0 : requestAnimationFrame(step);
  };

  const jump = (
    nextAxis: "horizontal" | "vertical",
    start: number,
    end: number,
    nextCross: number,
    nextRadius: number,
  ): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    axis = nextAxis;
    cross = nextCross;
    radius = nextRadius;
    Object.assign(edges[0], { pos: start, to: start, v: 0 });
    Object.assign(edges[1], { pos: end, to: end, v: 0 });
    paint();
  };

  return {
    jump,
    follow(nextAxis, start, end, nextCross, nextRadius) {
      if (!frame || nextAxis !== axis) return jump(nextAxis, start, end, nextCross, nextRadius);
      cross = nextCross;
      radius = nextRadius;
      edges[0].to = start;
      edges[1].to = end;
    },
    move(nextAxis, start, end, nextCross, nextRadius) {
      if (prefersReducedMotion() || nextAxis !== axis) {
        return jump(nextAxis, start, end, nextCross, nextRadius);
      }
      const [a, b] = edges;
      const forward = start + end >= a.to + b.to;
      Object.assign(forward ? b : a, { k: 240, d: 23 });
      Object.assign(forward ? a : b, { k: 75, d: 15 });
      cross = nextCross;
      radius = nextRadius;
      a.to = start;
      b.to = end;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    },
    setTone(tone) {
      setAttr(svg, "data-tone", tone);
    },
    dispose() {
      cancelAnimationFrame(frame);
      frame = 0;
      svg.remove();
    },
  };
}

function setProp(el: HTMLElement, name: string, value: string): void {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

/**
 * One stage of an `fp-progress-steps`: a progress track or connector, an
 * indicator, a name, an optional description, and optional content or trailing
 * slots.
 *
 * Design adapted from Astryx Stepper (`@astryxdesign/core`, Meta, MIT) in the
 * Fluid Plasma visual system.
 *
 * @slot - The step name, when `label` is not set.
 * @slot content - Rich step body rendered below the label and description.
 * @slot end - Trailing content rendered at the end of the label row.
 */
export class FpStep extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-step";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "state",
    "description",
    "status",
    "indicator",
    "icon",
    "optional",
    "disabled",
    "density",
  ];

  /** Name of the step. @property */
  label: string = "";
  /** Progress state of this step. @property */
  state: "done" | "current" | "pending" | "failed" = "pending";
  /** Supporting text shown below the label. @property */
  description: string = "";
  /** Semantic outcome status for the indicator glyph and tint. Never recolors the connector. @property */
  status: "" | "accent" | "success" | "warning" | "error" = "";
  /** Per-step override of the parent indicator preset. @property */
  indicator: "" | "auto" | "number" | "none" = "";
  /** Custom `fp-icon` name rendered as the step indicator. @property */
  icon: string = "";
  /** Marks the step as optional. @property */
  optional: boolean = false;
  /** Blocks activation of this step while keeping its button focusable. @property */
  disabled: boolean = false;
  /** Per-step density override. @property */
  density: "" | "compact" | "balanced" | "spacious" = "";

  #authoredText = "";
  #stepIndex = 0;
  #isFirstVisible = false;
  #isLast = false;
  #parentLayout: "separated" | "on-track" = "separated";
  #parentOrientation: "horizontal" | "vertical" = "horizontal";
  #parentIndicator: "auto" | "number" | "none" = "auto";
  #parentDensity: "compact" | "balanced" | "spacious" = "balanced";
  #parentInteractive = false;
  #parentCompact = false;
  #hasContent = false;
  #end: HTMLElement | null = null;
  #builtKey = "";
  #syncedKey = "";
  #descriptionId = `fp-step-description-${++stepSequence}`;

  /** Resolved display label for this step. */
  get resolvedLabel(): string {
    return this.label || this.text || this.#authoredText || "";
  }

  /** Resolved indicator mode for this step. */
  get resolvedIndicatorMode(): "auto" | "number" | "none" | "custom" {
    if (this.icon) return "custom";
    return this.indicator || this.#parentIndicator || "auto";
  }

  /** Whether this step currently owns slotted body content. */
  get hasStepContent(): boolean {
    return this.#hasContent;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#captureAuthoredText();
    this.addEventListener("click", this.#onClick);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#captureAuthoredText();
    const parent = this.parentElement;
    if (parent && parent.localName === "fp-progress-steps" && "notifyStepChange" in parent) {
      if (this.#ownKey() === this.#syncedKey && !this.#hasLooseNodes()) return;
      (parent as FpProgressSteps).notifyStepChange();
      return;
    }
    this.#build();
  }

  #ownKey(): string {
    return `${this.resolvedLabel}\0${this.state}\0${this.description}\0${this.status}\0${this.indicator}\0${this.icon}\0${this.optional ? 1 : 0}\0${this.disabled ? 1 : 0}\0${this.density}`;
  }

  #hasLooseNodes(): boolean {
    for (let node = this.firstChild; node; node = node.nextSibling) {
      if (node instanceof Element) {
        if (!node.hasAttribute("data-fp-part")) return true;
      } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
        return true;
      }
    }
    return false;
  }

  /** Called by parent `fp-progress-steps` to push shared layout and timing state. */
  syncFromParent(config: {
    /** Index of the current data point. */
    index: number;
    /** Marks the first step currently visible. */
    isFirstVisible: boolean;
    /** Marks the final step. */
    isLast: boolean;
    /** Arrangement of step content. */
    layout: "separated" | "on-track";
    /** Direction of step progression. */
    orientation: "horizontal" | "vertical";
    /** Marker displayed for the step. */
    indicator: "auto" | "number" | "none";
    /** Spacing between steps. */
    density: "compact" | "balanced" | "spacious";
    /** Allows activation of the step. */
    interactive: boolean;
    /** Uses the condensed step layout. */
    compact: boolean;
    /** Duration for the bar transition. */
    barDuration: string;
    /** Start delay for the bar transition. */
    barDelay: string;
    /** Duration for the before transition. */
    beforeDuration: string;
    /** Start delay for the before transition. */
    beforeDelay: string;
    /** Duration for the after transition. */
    afterDuration: string;
    /** Start delay for the after transition. */
    afterDelay: string;
    /** Duration for the content transition. */
    contentDuration: string;
    /** Start delay for the content transition. */
    contentDelay: string;
  }): void {
    this.#stepIndex = config.index;
    this.#isFirstVisible = config.isFirstVisible;
    this.#isLast = config.isLast;
    this.#parentLayout = config.layout;
    this.#parentOrientation = config.orientation;
    this.#parentIndicator = config.indicator;
    this.#parentDensity = config.density;
    this.#parentInteractive = config.interactive;
    this.#parentCompact = config.compact;
    setProp(this, "--fp-step-fill-duration", config.barDuration);
    setProp(this, "--fp-step-fill-delay", config.barDelay);
    setProp(this, "--fp-step-before-duration", config.beforeDuration);
    setProp(this, "--fp-step-before-delay", config.beforeDelay);
    setProp(this, "--fp-step-after-duration", config.afterDuration);
    setProp(this, "--fp-step-after-delay", config.afterDelay);
    setProp(this, "--fp-step-content-duration", config.contentDuration);
    setProp(this, "--fp-step-content-delay", config.contentDelay);
    this.#captureAuthoredText();
    this.#syncedKey = this.#ownKey();
    const key = `${this.#syncedKey}\0${config.index}\0${config.isFirstVisible ? 1 : 0}\0${config.isLast ? 1 : 0}\0${config.layout}\0${config.orientation}\0${config.indicator}\0${config.density}\0${config.interactive ? 1 : 0}\0${config.compact ? 1 : 0}`;
    if (key === this.#builtKey && !this.#hasLooseNodes()) return;
    this.#builtKey = key;
    this.#build();
  }

  /** Builds a visual indicator element matching this step's current state, for compact summary reuse. */
  createIndicatorSnapshot(): HTMLElement | null {
    const mode = this.resolvedIndicatorMode;
    if (mode === "none") return null;
    const holder = document.createElement("span");
    holder.setAttribute("data-fp-part", "indicator");
    holder.setAttribute("aria-hidden", "true");
    this.#populateIndicator(holder, mode);
    return holder;
  }

  #captureAuthoredText(): void {
    if (this.#authoredText) return;
    let text = "";
    for (const node of [...this.childNodes]) {
      if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
    }
    const trimmed = text.trim();
    if (trimmed) this.#authoredText = trimmed;
  }

  #onClick = (event: MouseEvent): void => {
    const trigger = (event.target as Element | null)?.closest('[data-fp-part="trigger"]');
    if (!trigger || !this.contains(trigger)) return;
    if (this.disabled) {
      event.preventDefault();
      return;
    }
    const parent = this.parentElement;
    if (parent && parent.localName === "fp-progress-steps" && "requestSelect" in parent) {
      (parent as FpProgressSteps).requestSelect(this.#stepIndex, this);
    }
  };

  #populateIndicator(container: HTMLElement, mode: "auto" | "number" | "none" | "custom"): void {
    const isActive = this.state === "current";
    const isFailed = this.state === "failed";
    const isDone = this.state === "done";
    const statusGlyph =
      mode === "auto" && !isActive && !isFailed && this.status && STATUS_GLYPHS[this.status]
        ? STATUS_GLYPHS[this.status]
        : null;
    const showNumber =
      mode === "number" || (mode === "auto" && !isActive && !isFailed && !isDone && !statusGlyph);

    setAttr(container, "data-kind", showNumber ? "number" : "icon");

    if (showNumber) {
      removePart(container, "glyph");
      removePart(container, "blob");
      setText(ensurePart(container, "span", "number"), String(this.#stepIndex + 1));
      return;
    }

    removePart(container, "number");
    if (mode === "custom") {
      removePart(container, "blob");
      const icon = ensureGlyph(container, "glyph", this.icon);
      setAttr(icon, "aria-hidden", "true");
      return;
    }

    if (isFailed) {
      removePart(container, "blob");
      const icon = ensureGlyph(container, "glyph", "x");
      setAttr(icon, "aria-hidden", "true");
      return;
    }

    if (isActive) {
      removePart(container, "glyph");
      if (!container.querySelector(':scope > [data-fp-part="blob"]')) {
        container.append(createCurrentBlob());
      }
      return;
    }

    removePart(container, "blob");
    const glyphName = statusGlyph ?? "check";
    const icon = ensureGlyph(container, "glyph", glyphName);
    setAttr(icon, "aria-hidden", "true");
  }

  #build(): void {
    if (!this.isConnected) return;
    const name = this.resolvedLabel;
    const mode = this.resolvedIndicatorMode;
    const hasIndicator = mode !== "none";
    const layout = this.#parentLayout;
    const orientation = this.#parentOrientation;
    const density = this.density || this.#parentDensity || "balanced";
    const isCompact = this.#parentCompact;
    const isOnTrack = layout === "on-track";
    const isVertical = orientation === "vertical";
    const isActive = this.state === "current";
    const isDone = this.state === "done";
    const isFailed = this.state === "failed";
    const hasButton = this.#parentInteractive && !isCompact;

    const existingContent = this.querySelector('[data-fp-part="content"]');
    const looseContent = [...this.querySelectorAll(':scope > [slot="content"]')];
    const builtEnd = [...this.querySelectorAll<HTMLElement>('[data-fp-part="end"]')].find(
      (node) => node.closest("fp-step") === this,
    );
    if (builtEnd) this.#end = builtEnd;
    const looseEnd = [...this.querySelectorAll(':scope > [slot="end"]')];
    if (looseEnd.length) {
      if (!this.#end) {
        this.#end = document.createElement("span");
        this.#end.setAttribute("data-fp-part", "end");
      }
      this.#end.append(...looseEnd);
    }

    for (const node of [...this.childNodes]) {
      if (node instanceof Element) {
        if (node.hasAttribute("data-fp-part")) continue;
        if (node.getAttribute("slot") === "content" || node.getAttribute("slot") === "end")
          continue;
      }
      node.remove();
    }

    this.#hasContent = Boolean(
      looseContent.length || (existingContent && existingContent.childElementCount > 0),
    );

    setAttr(this, "role", "listitem");
    setAttr(this, "aria-current", isActive ? "step" : null);
    setAttr(this, "data-layout", layout);
    setAttr(this, "data-orientation", orientation);
    setAttr(this, "data-density", density);
    setAttr(this, "data-indicator", hasIndicator ? "present" : "none");
    setAttr(this, "data-selected", isActive ? "" : null);
    setAttr(this, "data-disabled", this.disabled ? "" : null);
    setAttr(this, "data-compact", isCompact ? "" : null);
    setAttr(this, "data-first-visible", this.#isFirstVisible ? "" : null);
    setAttr(this, "data-last-step", this.#isLast ? "" : null);
    setAttr(this, "data-before-filled", isDone || isActive || isFailed ? "" : null);
    setAttr(this, "data-after-filled", isDone ? "" : null);
    setAttr(this, "data-bar-filled", isDone || isActive || isFailed ? "" : null);
    setAttr(this, "data-has-content", this.#hasContent ? "" : null);

    if (isOnTrack) {
      removePart(this, "bar");
      removePart(this, "body");
      const headTag = hasButton ? "button" : "div";
      const headPart = hasButton ? "trigger" : "header";
      removePart(this, hasButton ? "header" : "trigger");
      const head = ensurePart(this, headTag, headPart);
      if (head instanceof HTMLButtonElement) {
        head.type = "button";
        setAttr(head, "aria-disabled", this.disabled ? "true" : null);
        const statusSpoken = this.status ? STATUS_SPOKEN[this.status] : null;
        const stepStatus = statusSpoken ?? (isFailed ? "failed" : isDone ? "completed" : "");
        const accessible = stepStatus
          ? `Step ${this.#stepIndex + 1}: ${name}, ${stepStatus}`
          : `Step ${this.#stepIndex + 1}: ${name}`;
        setAttr(head, "aria-label", accessible);
      }

      const track = ensurePart(head, "div", "track");
      const before = ensurePart(track, "span", "connector-before");
      setAttr(before, "aria-hidden", "true");
      if (hasIndicator) {
        const indicator = ensurePart(track, "span", "indicator");
        setAttr(indicator, "aria-hidden", "true");
        this.#populateIndicator(indicator, mode);
      } else {
        removePart(track, "indicator");
      }
      const after = ensurePart(track, "span", "connector-after");
      setAttr(after, "aria-hidden", "true");
      if (
        before.nextElementSibling !==
        (hasIndicator ? track.querySelector(':scope > [data-fp-part="indicator"]') : after)
      ) {
        track.prepend(before);
      }
      if (after !== track.lastElementChild) track.append(after);

      if (!isCompact) {
        const meta = ensurePart(head, "div", "meta");
        const line = ensurePart(meta, "span", "line");
        setText(ensurePart(line, "span", "name"), name);
        this.#syncOptionalAndEnd(line);
        this.#syncDescription(meta);
        this.#describe(head);
      } else {
        removePart(head, "meta");
      }

      this.#syncSpoken(this, name, isCompact);
      this.#syncContentSlot(this, existingContent, looseContent, isVertical, true, isCompact);
      return;
    }

    removePart(this, "trigger");
    removePart(this, "header");
    removePart(this, "content-wrap");

    const bar = ensurePart(this, "span", "bar");
    setAttr(bar, "aria-hidden", "true");

    const body = ensurePart(this, "div", "body");
    if (isCompact) {
      removePart(body, "trigger");
      removePart(body, "header");
      this.#syncSpoken(body, name, true);
      this.#syncContentSlot(body, existingContent, looseContent, isVertical, false, true);
      return;
    }

    const headTag = hasButton ? "button" : "div";
    const headPart = hasButton ? "trigger" : "header";
    removePart(body, hasButton ? "header" : "trigger");
    const head = ensurePart(body, headTag, headPart);
    if (head instanceof HTMLButtonElement) {
      head.type = "button";
      setAttr(head, "aria-disabled", this.disabled ? "true" : null);
      const statusSpoken = this.status ? STATUS_SPOKEN[this.status] : null;
      const stepStatus = statusSpoken ?? (isFailed ? "failed" : isDone ? "completed" : "");
      const accessible = stepStatus
        ? `Step ${this.#stepIndex + 1}: ${name}, ${stepStatus}`
        : `Step ${this.#stepIndex + 1}: ${name}`;
      setAttr(head, "aria-label", accessible);
    }

    const line = ensurePart(head, "span", "line");
    if (hasIndicator) {
      const indicator = ensurePart(line, "span", "indicator");
      setAttr(indicator, "aria-hidden", "true");
      this.#populateIndicator(indicator, mode);
      if (indicator !== line.firstElementChild) line.prepend(indicator);
    } else {
      removePart(line, "indicator");
    }
    setText(ensurePart(line, "span", "name"), name);
    this.#syncOptionalAndEnd(line);
    this.#syncSpoken(line, name, false);
    this.#syncDescription(head);
    this.#describe(head);
    this.#syncContentSlot(body, existingContent, looseContent, isVertical, false, false);
  }

  #syncOptionalAndEnd(line: HTMLElement): void {
    if (this.optional) {
      setText(ensurePart(line, "span", "optional"), "Optional");
    } else {
      removePart(line, "optional");
    }
    if (this.#end?.childElementCount) {
      if (this.#end.parentElement !== line) line.append(this.#end);
    } else {
      removePart(line, "end");
    }
  }

  #syncDescription(container: HTMLElement): void {
    if (this.description) {
      const description = ensurePart(container, "span", "description");
      setText(description, this.description);
      setAttr(description, "id", this.#descriptionId);
    } else {
      removePart(container, "description");
    }
  }

  #describe(head: HTMLElement): void {
    if (!(head instanceof HTMLButtonElement)) return;
    setAttr(head, "aria-describedby", this.description ? this.#descriptionId : null);
  }

  #syncSpoken(container: HTMLElement, name: string, isCompact: boolean): void {
    const statusText = this.status ? STATUS_SPOKEN[this.status] : null;
    const stateText = statusText ?? STEP_SPOKEN[this.state] ?? "";
    const unavailable = isCompact && this.disabled ? "unavailable" : "";
    const text = isCompact
      ? [name, stateText, unavailable].filter(Boolean).join(", ")
      : stateText && `, ${stateText}`;
    if (text) setText(ensurePart(container, "span", "spoken"), text);
    else removePart(container, "spoken");
  }

  #syncContentSlot(
    container: HTMLElement,
    existingContent: Element | null,
    looseContent: Element[],
    isVertical: boolean,
    isOnTrack: boolean,
    isCompact: boolean,
  ): void {
    if (!this.#hasContent) {
      removePart(container, "content-wrap");
      removePart(container, "content");
      return;
    }
    if (isOnTrack && isVertical) {
      const wrap = ensurePart(container, "div", "content-wrap");
      const rail = ensurePart(wrap, "span", "connector-content");
      setAttr(rail, "aria-hidden", "true");
      const slotBox = ensurePart(wrap, "div", "content");
      if (existingContent && existingContent !== slotBox) {
        slotBox.append(...existingContent.childNodes);
        existingContent.remove();
      }
      if (looseContent.length) slotBox.append(...looseContent);
      slotBox.hidden = isCompact;
      if (wrap !== container.lastElementChild) container.append(wrap);
      return;
    }
    removePart(container, "content-wrap");
    const slotBox = ensurePart(container, "div", "content");
    if (existingContent && existingContent !== slotBox) {
      slotBox.append(...existingContent.childNodes);
      existingContent.remove();
    }
    if (looseContent.length) slotBox.append(...looseContent);
    slotBox.hidden = isCompact;
    adoptSlot(this, container, "content");
    if (slotBox !== container.lastElementChild) container.append(slotBox);
  }
}

/**
 * The stages of a task, in order. Set `current` to derive each step's state, or
 * leave it out and set `state` on each `fp-step`. Supports separated and
 * on-track layouts, narrow-width compact summaries, liquid active-step flow,
 * and non-linear keyboard navigation.
 *
 * Design adapted from Astryx Stepper (`@astryxdesign/core`, Meta, MIT) in the
 * Fluid Plasma visual system.
 *
 * @slot - `fp-step` elements.
 * @event step-select - Cancelable. Fired when an interactive step or compact control is activated (`detail: { index, step }`).
 */
export class FpProgressSteps extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-progress-steps";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "orientation",
    "current",
    "failed",
    "layout",
    "indicator",
    "density",
    "interactive",
    "collapse",
    "threshold",
  ];

  /** Accessible name of the list. @property */
  label: string = "Progress";
  /** Direction of the steps. @property */
  orientation: "horizontal" | "vertical" = "horizontal";
  /** Index of the running step. A value past the end means all are done. @property */
  current: number = -1;
  /** Marks the current step as failed. @property */
  failed: boolean = false;
  /** Where each step indicator sits relative to the progress track. @property */
  layout: "separated" | "on-track" = "separated";
  /** Default indicator style for child steps. @property */
  indicator: "auto" | "number" | "none" = "auto";
  /** Padding density of all steps. @property */
  density: "compact" | "balanced" | "spacious" = "balanced";
  /** Enables clicking and keyboard navigation across steps. @property */
  interactive: boolean = false;
  /** Compact presentation used when a horizontal stepper falls below `threshold` per step. @property */
  collapse: "controls" | "label" | "bare" | "none" = "controls";
  /** Per-step width in pixels below which horizontal labels collapse. @property */
  threshold: number = 112;

  #observer: MutationObserver | null = null;
  #resizeObserver: ResizeObserver | null = null;
  #rootWidth = 0;
  #seenCurrent: number | null = null;
  #previousCurrent: number | null = null;
  #syncing = false;
  #liquid: StepLiquidHandle | null = null;
  #liquidFrame = 0;
  #liquidIndex = -1;
  #liquidGeom = "";
  #liquidTargetObserver: ResizeObserver | null = null;
  #liquidTarget: Element | null = null;
  #snapshotKey = "";

  #onPrevClick = (): void => {
    this.#selectAdjacent(-1);
  };

  #onNextClick = (): void => {
    this.#selectAdjacent(1);
  };

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver((records) => {
      const authored = records.some((record) =>
        [...record.addedNodes, ...record.removedNodes].some(
          (node) => node instanceof Element && !node.hasAttribute("data-fp-part"),
        ),
      );
      if (authored) this.#sync();
    });
    this.#observer.observe(this, { childList: true });
    this.#resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? this.clientWidth;
      if (Math.abs(width - this.#rootWidth) < 1) return;
      this.#rootWidth = width;
      this.#sync();
    });
    this.#resizeObserver.observe(this);
    this.#rootWidth = this.clientWidth;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    cancelAnimationFrame(this.#liquidFrame);
    this.#liquidFrame = 0;
    this.#dropLiquid();
  }

  #dropLiquid(): void {
    this.#liquidTargetObserver?.disconnect();
    this.#liquidTargetObserver = null;
    this.#liquidTarget = null;
    this.#liquid?.dispose();
    this.#liquid = null;
    this.#liquidIndex = -1;
    this.#liquidGeom = "";
    this.removeAttribute("data-liquid");
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Called by a child `fp-step` when its own attributes change. */
  notifyStepChange(): void {
    if (this.#syncing) return;
    this.#sync();
  }

  /** Called when a user activates an interactive step or compact navigation button. */
  requestSelect(index: number, step: FpStep): void {
    const allowed = emit(this, "step-select", { detail: { index, step }, cancelable: true });
    if (allowed && this.current >= 0) {
      this.current = index;
    }
  }

  #steps(): FpStep[] {
    return [...this.querySelectorAll<FpStep>(":scope > fp-step")];
  }

  #position(steps: FpStep[]): { active: FpStep | null; back: number; ahead: number } {
    const index = steps.findIndex((s) => s.state === "current" || s.state === "failed");
    if (index >= 0) return { active: steps[index]!, back: index, ahead: index };
    if (this.current >= steps.length) {
      return { active: null, back: steps.length, ahead: steps.length };
    }
    const lastDone = steps.map((s) => s.state).lastIndexOf("done");
    return { active: null, back: lastDone + 1, ahead: lastDone };
  }

  #adjacentEnabledIndex(steps: FpStep[], active: number, delta: -1 | 1): number | null {
    for (let i = active + delta; i >= 0 && i < steps.length; i += delta) {
      if (!steps[i]!.disabled) return i;
    }
    return null;
  }

  #sync(): void {
    if (!this.isConnected || this.#syncing) return;
    this.#syncing = true;
    try {
      const measuredWidth = this.#rootWidth || this.clientWidth;
      setAttr(this, "aria-label", this.label);

      const steps = this.#steps();
      const effectiveCurrent = this.current;
      if (this.#seenCurrent === null) {
        this.#seenCurrent = effectiveCurrent;
        this.#previousCurrent = effectiveCurrent;
      } else if (this.#seenCurrent !== effectiveCurrent) {
        this.#previousCurrent = this.#seenCurrent;
        this.#seenCurrent = effectiveCurrent;
      }

      if (effectiveCurrent >= 0) {
        steps.forEach((step, index) => {
          const state =
            index < effectiveCurrent
              ? "done"
              : index > effectiveCurrent
                ? "pending"
                : this.failed
                  ? "failed"
                  : "current";
          setAttr(step, "state", state);
          if (step.state !== state) step.state = state;
        });
      }

      const isHorizontal = this.orientation === "horizontal";
      const threshold = Number(this.threshold) || 112;
      const isCompact =
        isHorizontal &&
        this.collapse !== "none" &&
        measuredWidth > 0 &&
        steps.length > 0 &&
        measuredWidth / steps.length < threshold;

      setAttr(this, "data-layout", this.layout);
      setAttr(this, "data-compact", isCompact ? "" : null);

      const isSingleAdvance =
        effectiveCurrent >= 0 &&
        this.#previousCurrent !== null &&
        effectiveCurrent === this.#previousCurrent + 1;
      const animatedSpan = this.#previousCurrent ?? -1;

      const isVertical = this.orientation === "vertical";
      const arrivalShare = isVertical ? OT_ARRIVAL_V : OT_ARRIVAL_H;
      const leavingShare = 1 - arrivalShare;

      const timingFor = (
        spanIndex: number,
        offset: number,
        share: number,
      ): { duration: string; delay: string } => {
        if (!isSingleAdvance || spanIndex !== animatedSpan) {
          return { duration: "0ms", delay: "0ms" };
        }
        return { duration: scaleTime(share), delay: scaleTime(offset) };
      };

      steps.forEach((step, index) => {
        const barTiming = timingFor(index - 1, 0, 1);
        const beforeTiming = timingFor(index - 1, leavingShare, arrivalShare);
        const hasContentSeg = isVertical && Boolean(step.hasStepContent);
        const railShare = leavingShare * (hasContentSeg ? OT_RAIL_SHARE : 1);
        const contentShare = leavingShare - railShare;
        const afterTiming = timingFor(index, 0, railShare);
        const contentTiming = timingFor(index, railShare, contentShare);

        if (typeof step.syncFromParent === "function") {
          step.syncFromParent({
            index,
            isFirstVisible: index === 0,
            isLast: index === steps.length - 1,
            layout: this.layout,
            orientation: this.orientation,
            indicator: this.indicator,
            density: this.density,
            interactive: this.interactive,
            compact: isCompact,
            barDuration: barTiming.duration,
            barDelay: barTiming.delay,
            beforeDuration: beforeTiming.duration,
            beforeDelay: beforeTiming.delay,
            afterDuration: afterTiming.duration,
            afterDelay: afterTiming.delay,
            contentDuration: contentTiming.duration,
            contentDelay: contentTiming.delay,
          });
        }
      });

      this.#syncSummary(steps, isCompact);
      this.#queueLiquid();
    } finally {
      this.#syncing = false;
    }
  }

  #queueLiquid(): void {
    cancelAnimationFrame(this.#liquidFrame);
    this.#liquidFrame = requestAnimationFrame(() => {
      this.#liquidFrame = 0;
      this.#syncLiquid();
    });
  }

  #syncLiquid(): void {
    if (!this.isConnected) return;
    const steps = this.#steps();
    const activeIdx = steps.findIndex((s) => s.state === "current" || s.state === "failed");
    const active = activeIdx >= 0 ? steps[activeIdx] : null;
    if (!active || this.layout === "on-track") {
      this.#dropLiquid();
      return;
    }

    const target = active.querySelector<HTMLElement>('[data-fp-part="bar"]');
    if (!target || !target.getClientRects().length) return;

    if (this.#liquidTarget !== target) {
      this.#liquidTargetObserver?.disconnect();
      this.#liquidTarget = target;
      this.#liquidTargetObserver = new ResizeObserver(() => this.#queueLiquid());
      this.#liquidTargetObserver.observe(target);
    }

    const own = this.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    if (!own.width || !box.width || !box.height) return;

    const axis = this.orientation;
    const start = axis === "horizontal" ? box.left - own.left : box.top - own.top;
    const end = axis === "horizontal" ? box.right - own.left : box.bottom - own.top;
    const cross =
      axis === "horizontal"
        ? box.top - own.top + box.height / 2
        : box.left - own.left + box.width / 2;
    const radius = Math.min(box.width, box.height) / 2;

    const fresh = !this.#liquid || !this.querySelector(':scope > [data-fp-part="liquid"]');
    const tone = active.state === "failed" ? "failed" : "current";
    const geom = `${axis}|${start}|${end}|${cross}|${radius}|${activeIdx}|${tone}`;
    if (!fresh && geom === this.#liquidGeom) return;
    this.#liquidGeom = geom;
    if (fresh) {
      this.#liquid?.dispose();
      this.#liquid = mountStepLiquid(this);
    }
    setAttr(this, "data-liquid", "");
    this.#liquid!.setTone(tone);

    const prev = this.#liquidIndex;
    this.#liquidIndex = activeIdx;
    if (fresh || prev < 0) {
      this.#liquid!.jump(axis, start, end, cross, radius);
    } else if (prev === activeIdx) {
      this.#liquid!.follow(axis, start, end, cross, radius);
    } else {
      this.#liquid!.move(axis, start, end, cross, radius);
    }
  }

  #syncSummary(steps: FpStep[], isCompact: boolean): void {
    const { active, back, ahead } = this.#position(steps);
    const showControls = this.collapse === "controls" && this.interactive;
    const showSummary =
      isCompact && this.collapse !== "bare" && steps.length > 0 && Boolean(active || showControls);
    this.#syncListRole(steps, showSummary && showControls);
    if (!showSummary) {
      removePart(this, "summary");
      return;
    }

    const summary = ensurePart(this, "div", "summary");
    setAttr(summary, "role", "presentation");
    if (summary !== this.lastElementChild) this.append(summary);

    if (showControls) {
      const prev = ensurePart(summary, "button", "prev");
      prev.type = "button";
      setAttr(prev, "aria-label", "Previous step");
      prev.disabled = this.#adjacentEnabledIndex(steps, back, -1) === null;
      prev.onclick = this.#onPrevClick;
      const prevIcon = ensureGlyph(prev, "glyph", "caret-left");
      setAttr(prevIcon, "aria-hidden", "true");
    } else {
      removePart(summary, "prev");
    }

    const body = ensurePart(summary, "div", "summary-body");
    setAttr(body, "aria-hidden", "true");
    setAttr(body, "data-state", active?.state ?? null);
    setAttr(body, "data-status", active?.status || null);
    this.#syncSummaryBody(body, active, active ? steps.indexOf(active) : -1);

    if (showControls) {
      const next = ensurePart(summary, "button", "next");
      next.type = "button";
      setAttr(next, "aria-label", "Next step");
      next.disabled = this.#adjacentEnabledIndex(steps, ahead, 1) === null;
      next.onclick = this.#onNextClick;
      const nextIcon = ensureGlyph(next, "glyph", "caret-right");
      setAttr(nextIcon, "aria-hidden", "true");
      if (next !== summary.lastElementChild) summary.append(next);
    } else {
      removePart(summary, "next");
    }
  }

  #syncSummaryBody(body: HTMLElement, step: FpStep | null, index: number): void {
    if (!step) {
      removePart(body, "summary-row");
      removePart(body, "summary-description");
      return;
    }
    const row = ensurePart(body, "div", "summary-row");
    const shown = row.querySelector(':scope > [data-fp-part="indicator"]');
    const mode = this.layout === "on-track" ? "none" : step.resolvedIndicatorMode;
    const key = `${index}\0${mode}\0${step.state}\0${step.status}\0${step.icon}`;
    if (mode === "none") {
      shown?.remove();
    } else if (!shown || key !== this.#snapshotKey) {
      shown?.remove();
      const snapshot = step.createIndicatorSnapshot?.();
      if (snapshot) row.prepend(snapshot);
    }
    this.#snapshotKey = key;
    setText(ensurePart(row, "span", "summary-label"), step.resolvedLabel);
    if (step.optional) {
      setText(ensurePart(row, "span", "optional"), "Optional");
    } else {
      removePart(row, "optional");
    }
    if (step.description) {
      setText(ensurePart(body, "span", "summary-description"), step.description);
    } else {
      removePart(body, "summary-description");
    }
  }

  #selectAdjacent(delta: -1 | 1): void {
    const steps = this.#steps();
    const { back, ahead } = this.#position(steps);
    const target = this.#adjacentEnabledIndex(steps, delta < 0 ? back : ahead, delta);
    if (target !== null) this.requestSelect(target, steps[target]!);
  }

  #syncListRole(steps: FpStep[], hasControls: boolean): void {
    setAttr(this, "role", hasControls ? "group" : "list");
    if (!hasControls) {
      removePart(this, "list");
      return;
    }
    for (const step of steps) step.id ||= `fp-step-${++stepSequence}`;
    const list = ensurePart(this, "span", "list");
    setAttr(list, "role", "list");
    setAttr(list, "aria-label", this.label);
    setAttr(list, "aria-owns", steps.map((step) => step.id).join(" "));
  }
}

FpStep.define();
FpProgressSteps.define();

/** Supported values of `FpStep.state`. */
export type FpStepState = FpStep["state"];
/** Supported values of `FpStep.status`. */
export type FpStepStatus = FpStep["status"];
/** Supported values of `FpStep.indicator`. */
export type FpStepIndicator = FpStep["indicator"];
/** Supported values of `FpProgressSteps.orientation`. */
export type FpProgressStepsOrientation = FpProgressSteps["orientation"];
/** Supported values of `FpProgressSteps.layout`. */
export type FpProgressStepsLayout = FpProgressSteps["layout"];
/** Supported values of `FpProgressSteps.density`. */
export type FpProgressStepsDensity = FpProgressSteps["density"];
/** Supported values of `FpProgressSteps.collapse`. */
export type FpProgressStepsCollapse = FpProgressSteps["collapse"];
