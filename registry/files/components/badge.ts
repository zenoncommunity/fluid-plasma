/**
 * Registers `<fp-badge>` and exports the corresponding element class.
 *
 * @module
 */

import { drawShapes, type ArtShape } from "../runtime/art.ts";
import { svgNode } from "../runtime/chart.ts";
import { devWarn, FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";

const ICON = ':scope [data-fp-part="icon"]';
const LINK = ':scope > a[data-fp-part="link"]';
const MARK = ':scope [data-fp-part="mark"]';

const CHIP_NAMES = {
  address: "Address",
  contract: "Contract",
  pillar: "Pillar",
  token: "Token",
  hash: "Hash",
  momentum: "Momentum",
  transaction: "Transaction",
  checking: "Checking",
  invalid: "Invalid",
  znn: "ZNN",
  qsr: "QSR",
  plasma: "Plasma",
  bridge: "Bridge",
  "accelerator-z": "Accelerator-Z",
  sentinel: "Sentinel",
  stake: "Stake",
  swap: "Swap",
  htlc: "HTLC",
  liquidity: "Liquidity",
  spork: "Spork",
  "token-contract": "Token contract",
  sentry: "Sentry",
} as const;

/** Built-in badge chip name. */
export type FpChipType = keyof typeof CHIP_NAMES;

/** Vector paths and dimensions for a badge chip. */
export interface FpChipMark {
  /** Width in local drawing units. */
  readonly width: number;
  /** Height in local drawing units. */
  readonly height: number;
  /** Paths drawn in back-to-front order. */
  readonly shapes: readonly ArtShape[];
  /** Optional foreground symbol. */
  readonly glyph?: ArtShape;
}

const marks: Partial<Record<FpChipType, FpChipMark>> = {};
const chips = new Set<FpBadge>();
const DRAWN_LETTER = "M";

/**
 * A short status or count label. With `href` the whole badge is a link. With
 * `chip` it names a thing on the network, with that thing's mark and colors.
 *
 * Anatomy from `09.02 Badge` in `design/fluid-plasma.figcraft`: always a
 * squircle, never a pill, no status dot. Chips from the `Chip` art in
 * `design/primitives`.
 */
export class FpBadge extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-badge";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["status", "appearance", "icon", "href", "chip"];

  /** Adds the chip marks that every fp-badge can draw, and redraws the chips on the page. */
  static registerChips(art: Partial<Record<FpChipType, FpChipMark>>): void {
    Object.assign(marks, art);
    for (const badge of chips) badge.#syncMark();
  }

  /** Status color. @property */
  status: "neutral" | "info" | "success" | "warning" | "error" = "neutral";
  /** Fill style: tinted, solid, or outlined. @property */
  appearance: "tint" | "solid" | "outline" = "tint";
  /** Name of an fp-icon shown before the text. @property */
  icon: string = "";
  /** Turns the badge into a link to this URL. @property */
  href: string = "";
  /**
   * The kind of thing the text names, which picks the mark and colors in place
   * of `status` and `appearance`. Marks need `@znn/fp/chips`, or `badge-chips.ts` in copied code. @property
   */
  chip: FpChipType | "" = "";

  #observer: MutationObserver | null = null;
  #drawnArt: FpChipMark | null = null;
  #drawnKey = "";

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    chips.delete(this);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#drawnArt = null;
    this.#drawnKey = "";
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#syncLink();
    this.#syncIcon();
    this.#watch();
    this.#syncMark();
  }

  #syncLink(): void {
    let link = this.querySelector<HTMLAnchorElement>(LINK);
    if (!this.href) {
      link?.replaceWith(...link.childNodes);
      return;
    }
    if (!link) {
      link = document.createElement("a");
      link.setAttribute("data-fp-part", "link");
      link.append(...this.childNodes);
      this.append(link);
    }
    setAttr(link, "href", this.href);
  }

  #syncIcon(): void {
    let icon = this.querySelector(ICON);
    if (!this.icon) {
      icon?.remove();
      return;
    }
    if (!icon) {
      icon = document.createElement("fp-icon");
      icon.setAttribute("data-fp-part", "icon");
      icon.setAttribute("name", this.icon);
      (this.querySelector(LINK) ?? this).prepend(icon);
    }
    setAttr(icon, "name", this.icon);
  }

  #watch(): void {
    if (!this.chip || !this.isConnected) {
      chips.delete(this);
      this.#observer?.disconnect();
      this.#observer = null;
      return;
    }
    chips.add(this);
    if (this.#observer) return;
    this.#observer = new MutationObserver((records) => {
      const mark = this.querySelector(MARK);
      if (records.some(({ target }) => !mark?.contains(target))) this.#syncMark();
    });
    this.#observer.observe(this, { childList: true, subtree: true, characterData: true });
  }

  #text(): string {
    const home = this.querySelector(LINK) ?? this;
    return [...home.childNodes]
      .filter((node) => !(node instanceof Element && node.hasAttribute("data-fp-part")))
      .map((node) => node.textContent)
      .join("")
      .trim();
  }

  #art(type: FpChipType): FpChipMark | undefined {
    if (!Object.hasOwn(CHIP_NAMES, type)) {
      devWarn(FpBadge, `unknown chip "${type}"`);
      return undefined;
    }
    const art = marks[type];
    if (!art) {
      queueMicrotask(() => {
        if (!marks[type])
          devWarn(
            FpBadge,
            'chip marks need import "@znn/fp/chips" (copied code: "./badge-chips.ts")',
          );
      });
    }
    return art;
  }

  #syncMark(): void {
    let mark = this.querySelector<HTMLElement>(MARK);
    const type = this.chip;
    const art = type ? this.#art(type) : undefined;
    if (!type || !art) {
      mark?.remove();
      this.#drawnArt = null;
      this.#drawnKey = "";
      this.#observer?.takeRecords();
      return;
    }
    if (!mark) {
      mark = document.createElement("span");
      mark.setAttribute("data-fp-part", "mark");
      mark.append(svgNode("svg", "art"));
      mark.firstElementChild!.setAttribute("aria-hidden", "true");
      (this.querySelector(LINK) ?? this).prepend(mark);
      this.#drawnArt = null;
      this.#drawnKey = "";
    }
    const text = this.#text();
    const letter = art.glyph ? ([...text][0] ?? "").toUpperCase() : "";
    const typed = letter !== "" && letter !== DRAWN_LETTER;
    const drawKey = `${type}|${typed ? letter : ""}`;
    if (this.#drawnArt !== art || this.#drawnKey !== drawKey) {
      mark.style.inlineSize = `${art.width / 16}rem`;
      mark.style.blockSize = `${art.height / 16}rem`;
      const svg = mark.firstElementChild!;
      setAttr(svg, "viewBox", `0 0 ${art.width} ${art.height}`);
      drawShapes(svg, art.glyph && !typed ? [...art.shapes, art.glyph] : art.shapes);
      setAttr(mark, "data-letter", typed ? letter : null);
      this.#drawnArt = art;
      this.#drawnKey = drawKey;
    }
    const name = CHIP_NAMES[type];
    const said = text.toLowerCase().includes(name.toLowerCase());
    setAttr(mark, "role", said ? null : "img");
    setAttr(mark, "aria-label", said ? null : name);
    setAttr(mark, "aria-hidden", said ? "true" : null);
    this.#observer?.takeRecords();
  }
}

FpBadge.define();

/** Supported values of `FpBadge.status`. */
export type FpBadgeStatus = FpBadge["status"];
/** Supported values of `FpBadge.appearance`. */
export type FpBadgeAppearance = FpBadge["appearance"];
