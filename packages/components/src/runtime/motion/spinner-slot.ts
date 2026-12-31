import {
  mountBlobSpinner,
  type BlobSpinnerHandle,
  type BlobSpinnerOptions,
} from "./blob-spinner.ts";

/**
 * Keeps one spinner canvas inside a slot element. Re-rendering empties the
 * slot, so call `sync` after every render and `dispose` on disconnect.
 */
export class SpinnerSlot {
  #handle: BlobSpinnerHandle | null = null;
  #canvas: HTMLCanvasElement | null = null;

  sync(slot: Element | null, options: BlobSpinnerOptions): void {
    if (!slot) {
      this.dispose();
      return;
    }
    if (this.#canvas?.parentElement === slot && this.#canvas.hasAttribute("data-fp-motion")) {
      this.#handle?.update(options);
      return;
    }
    this.dispose();
    this.#canvas = document.createElement("canvas");
    this.#canvas.className = "spinner";
    this.#canvas.setAttribute("aria-hidden", "true");
    slot.append(this.#canvas);
    this.#handle = mountBlobSpinner(this.#canvas, options);
  }

  dispose(): void {
    this.#handle?.dispose();
    this.#canvas?.remove();
    this.#handle = null;
    this.#canvas = null;
  }
}
