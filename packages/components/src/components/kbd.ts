/**
 * Registers `<fp-kbd>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";
import { ensurePart, setAttr } from "../runtime/parts.ts";

/** Supported kbd surface values for `fp-kbd`. */
export type FpKbdSurface = "page" | "ink";

/**
 * One key, a chord such as `Ctrl K`, or a sequence such as `G then W`.
 *
 * Anatomy from `11.07 Keyboard key` in `design/fluid-plasma.figcraft`.
 */
export class FpKbd extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-kbd";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["keys", "surface"];

  /** Keys, split by spaces. The word `then` starts the next step. @property */
  keys: string = "";
  /** `ink` wraps the keys in their own dark tray. @property */
  surface: FpKbdSurface = "page";

  #authored: string | null = null;
  #rendered: string | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.#authored ??= (this.querySelector("[data-fp-part]") ? "" : this.textContent)!.trim();
    super.connectedCallback();
    this.#sync();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const raw = (this.keys || this.#authored || "").trim();
    const root = ensurePart(this, "kbd", "chord");
    if (this.childNodes.length > 1) {
      for (const node of [...this.childNodes]) if (node !== root) node.remove();
    }
    if (raw === this.#rendered && (raw === "" || root.childElementCount > 0)) return;
    this.#rendered = raw;
    const words = raw ? raw.split(/\s+/) : [];
    root.replaceChildren(
      ...words.map((word) => {
        const then = word === "then";
        const node = document.createElement(then ? "span" : "kbd");
        setAttr(node, "data-fp-part", then ? "then" : "key");
        node.textContent = word;
        return node;
      }),
    );
    if (!words.length) this.warnMissingAccessibleName();
  }
}

FpKbd.define();
