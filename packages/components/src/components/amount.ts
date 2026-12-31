/**
 * Registers `<fp-amount>` and exports the corresponding element class.
 *
 * @module
 */

import {
  formatAmount,
  isNativeToken,
  QSR_TOKEN_STANDARD,
  shortTokenStandard,
  ZNN_TOKEN_STANDARD,
} from "../runtime/amount.ts";
import { devWarn, FpBase } from "../runtime/fp-base.ts";
import { createDigitRoll } from "../runtime/motion/digit-roll.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpZts } from "./zts.ts";

const sizeOf = (text: string): number => Number.parseFloat(text.replaceAll(",", "")) || 0;

/**
 * A token amount, or the name of a token. The ticker follows the number. Without
 * a `value` it names the token: mark, then ticker. Any token but ZNN and QSR,
 * told apart by token standard, also shows a short token standard.
 *
 * Put no mark on amounts in text or headline values. Set `mark` only in tables
 * that mix tokens. In a column of one token, put the ticker in the header and
 * set `bare` on the cells. Set `short` only in tables and chart axes.
 */
export class FpAmount extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-amount";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "value",
    "decimals",
    "symbol",
    "token",
    "mark",
    "bare",
    "short",
    "roll",
  ];

  /** Exact integer in base units. Empty names the token. @property */
  value: string = "";
  /** Decimals of the token, 0 to 18. Required with a `value`. @property */
  decimals: string = "";
  /** Ticker of the token. @property */
  symbol: string = "";
  /** Token standard. It tells ZNN and QSR from tokens that share a symbol. @property */
  token: string = "";
  /** Shows the token mark after the amount, for tables that mix tokens. @property */
  mark: boolean = false;
  /** Shows the number alone, for a column whose header names the token. @property */
  bare: boolean = false;
  /** Shortens the number. The full value stays in the title and for screen readers. @property */
  short: boolean = false;
  /** Moves the digits that change. Off under reduced motion. @property */
  roll: boolean = false;

  readonly #digits = createDigitRoll();
  #shown = "";

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#digits.stop();
  }

  #build(): void {
    if (!this.isConnected) return;
    if (!this.querySelector(":scope > [data-fp-part]")) this.replaceChildren();
    const value = String(this.value);
    const standard = this.token;
    if (!standard) devWarn(FpAmount, "set token, so a shared symbol cannot pass for another token");
    const named = value === "";
    if (named) this.#clearNumber();
    else this.#number(value);
    if (!named && this.bare) {
      for (const node of this.querySelectorAll(":scope > :not([data-fp-part='number'])")) {
        node.remove();
      }
      for (const node of [...this.childNodes]) {
        if (node.nodeType === Node.TEXT_NODE) node.remove();
      }
      return;
    }
    this.#name(standard, named);
  }

  #clearNumber(): void {
    this.#digits.stop();
    this.#shown = "";
    removePart(this, "number");
    this.removeAttribute("title");
  }

  #number(value: string): void {
    const decimals = String(this.decimals) === "" ? Number.NaN : Number(this.decimals);
    const full = formatAmount(value, decimals);
    if (full === null) devWarn(FpAmount, "value must be an integer string and decimals 0 to 18");
    const text =
      (full !== null && this.short ? formatAmount(value, decimals, { short: true }) : full) ??
      "Unavailable";
    let box = this.querySelector<HTMLElement>(':scope > [data-fp-part="number"]');
    if (!box) {
      box = document.createElement("span");
      box.setAttribute("data-fp-part", "number");
      this.prepend(box);
    }
    const digits = ensurePart(box, "span", "digits");
    const before = this.#shown;
    setText(digits, text);
    this.#shown = text;
    const clipped = full !== null && text !== full;
    setAttr(digits, "aria-hidden", clipped ? "true" : null);
    if (clipped) setText(ensurePart(box, "span", "exact"), full);
    else removePart(box, "exact");
    setAttr(this, "title", clipped ? `${full} ${this.symbol}`.trim() : null);
    if (this.roll && full !== null) {
      this.#digits.update(digits, before, text, sizeOf(text) < sizeOf(before) ? -9 : 9);
    } else this.#digits.stop();
  }

  #name(standard: string, named: boolean): void {
    const marked = named || this.mark;
    let glyph = this.querySelector<FpZts>(`:scope > ${FpZts.tagName}`);
    if (marked) {
      if (!glyph) {
        glyph = document.createElement(FpZts.tagName) as FpZts;
        glyph.setAttribute("size", "s");
      }
      setAttr(
        glyph,
        "token",
        standard === ZNN_TOKEN_STANDARD ? "znn" : standard === QSR_TOKEN_STANDARD ? "qsr" : "zts",
      );
      setAttr(glyph, "symbol", this.symbol);
    } else glyph?.remove();

    let name = this.querySelector<HTMLElement>(':scope > [data-fp-part="name"]');
    if (!name) {
      name = document.createElement("span");
      name.setAttribute("data-fp-part", "name");
      this.append(name);
    }
    setText(ensurePart(name, "span", "ticker"), this.symbol);
    if (standard && !isNativeToken(standard)) {
      const address = ensurePart(name, "span", "token");
      setText(address, shortTokenStandard(standard));
      setAttr(address, "title", standard);
      if (!name.querySelector(":scope > [data-fp-part='gap']")) {
        const gap = document.createElement("span");
        gap.setAttribute("data-fp-part", "gap");
        gap.textContent = " ";
        address.before(gap);
      }
    } else {
      removePart(name, "token");
      removePart(name, "gap");
    }
    this.#order(named, marked ? glyph : null, name);
  }

  #order(named: boolean, glyph: FpZts | null, name: HTMLElement): void {
    const number = this.querySelector(':scope > [data-fp-part="number"]');
    const wanted: (Node | null)[] = named ? [glyph, name] : [number, name, glyph];
    const parts = wanted.filter((node): node is Node => node !== null);
    const nodes = parts.flatMap((node, i) => (i ? [" ", node] : [node]));
    const current = [...this.childNodes];
    const same =
      current.length === nodes.length &&
      nodes.every((node, i) =>
        typeof node === "string" ? current[i]!.textContent === node : current[i] === node,
      );
    if (!same) this.replaceChildren(...nodes);
  }
}

FpAmount.define();
