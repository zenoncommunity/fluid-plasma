/**
 * Registers `<fp-stat-tile>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowDown } from "@znn/fp-icons/icons/arrow-down.ts";
import { iconArrowUp } from "@znn/fp-icons/icons/arrow-up.ts";
import { iconMinus } from "@znn/fp-icons/icons/minus.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconArrowDown, iconArrowUp, iconMinus]);

const STAT_GLYPHS = { up: "arrow-up", down: "arrow-down", flat: "minus" } as const;

function rollText(target: HTMLElement, before: string, after: string): void {
  if (
    !before ||
    before === after ||
    prefersReducedMotion() ||
    typeof target.animate !== "function"
  ) {
    return;
  }
  const shift = before.length - after.length;
  target.replaceChildren(
    ...[...after].map((char, index) => {
      const cell = document.createElement("span");
      cell.textContent = char;
      cell.style.display = "inline-block";
      if (char === " ") cell.style.whiteSpace = "pre";
      if (before[index + shift] !== char) {
        cell.animate(
          [
            { translate: "0 0.6em", opacity: 0 },
            { translate: "0 0", opacity: 1 },
          ],
          { duration: 320, easing: "cubic-bezier(0.3, 1.45, 0.5, 1)" },
        );
      }
      return cell;
    }),
  );
}

/**
 * One headline number on an ink tile, with its change and source. The change
 * carries an `<fp-icon>` so direction never rests on color alone.
 *
 * Anatomy from `12.03 Stat tile` in `design/fluid-plasma.figcraft`.
 */
export class FpStatTile extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-stat-tile";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "value",
    "trend",
    "change",
    "source",
    "note",
    "loading",
    "unavailable",
  ];

  /** What the number measures. @property */
  label: string = "";
  /** The number, already formatted. @property */
  value: string = "";
  /** Direction of the change. @property */
  trend: "up" | "down" | "flat" | "none" = "none";
  /** Words describing the change. @property */
  change: string = "";
  /** Where the number came from. @property */
  source: string = "";
  /** Reason shown when unavailable. @property */
  note: string = "";
  /** Shows placeholders. @property */
  loading: boolean = false;
  /** Says the number could not be read. @property */
  unavailable: boolean = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #build(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.label || null);
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    const kind = this.loading ? "loading" : this.unavailable ? "unavailable" : "value";
    if (this.dataset.kind !== kind) {
      this.dataset.kind = kind;
      this.replaceChildren();
    }
    setText(ensurePart(this, "span", "label"), this.label);
    if (kind === "loading") {
      ensurePart(this, "span", "bone");
      ensurePart(this, "span", "subbone");
      return;
    }
    if (kind === "unavailable") {
      setText(ensurePart(this, "span", "missing"), "Unavailable");
      if (this.note) setText(ensurePart(this, "span", "note"), this.note);
      else removePart(this, "note");
      return;
    }
    const valueEl = ensurePart(this, "span", "value");
    const prevValue = valueEl.textContent ?? "";
    setText(valueEl, this.value);
    rollText(valueEl, prevValue, this.value);
    const glyph = STAT_GLYPHS[this.trend as keyof typeof STAT_GLYPHS];
    if (glyph) {
      const change = ensurePart(this, "span", "change");
      ensureGlyph(change, "glyph", glyph);
      const textEl = ensurePart(change, "span", "text");
      const prevChange = textEl.textContent ?? "";
      setText(textEl, this.change);
      rollText(textEl, prevChange, this.change);
    } else removePart(this, "change");
    if (this.source) setText(ensurePart(this, "span", "source"), this.source);
    else removePart(this, "source");
    const source = this.querySelector(':scope > [data-fp-part="source"]');
    if (source && source !== this.lastElementChild) this.append(source);
  }
}

FpStatTile.define();

/** Supported values of `FpStatTile.trend`. */
export type FpStatTrend = FpStatTile["trend"];
