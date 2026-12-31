/**
 * Registers `<fp-skeleton>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";

type Bone = string | { group: string; bones: Bone[] };

const SKELETON_SHAPES: Record<string, Bone[]> = {
  line: ["line"],
  text: ["full", "most", "part"],
  "avatar-row": ["avatar", { group: "column", bones: ["name", "meta"] }],
  "table-row": ["cell-a", "cell-b", "cell-c", "cell-d"],
  tile: ["label", "figure", "caption"],
  card: ["media", "title", "caption-wide"],
};

function bone(shape: Bone): HTMLElement {
  const node = document.createElement("span");
  if (typeof shape === "string") {
    node.setAttribute("data-fp-part", "bone");
    node.dataset.bone = shape;
  } else {
    node.setAttribute("data-fp-part", shape.group);
    node.append(...shape.bones.map(bone));
  }
  return node;
}

/**
 * A placeholder in the shape of the content that is coming. It is hidden from
 * assistive technology unless it has a `label`, so name one per loading region.
 *
 * Anatomy from `09.04 Skeleton` in `design/fluid-plasma.figcraft`.
 */
export class FpSkeleton extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-skeleton";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["type", "shimmer", "label"];

  /** Shape of the content. @property */
  type: "line" | "text" | "avatar-row" | "table-row" | "tile" | "card" = "line";
  /** Sweeps a highlight across the bones. Stays still under reduced motion. @property */
  shimmer: boolean = false;
  /** Announces the loading region. @property */
  label: string = "";

  #watch: IntersectionObserver | null = null;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
    this.#pauseOffscreen();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    this.#watch?.disconnect();
    this.#watch = null;
    super.disconnectedCallback();
  }

  #pauseOffscreen(): void {
    if (!this.isConnected || !this.shimmer) {
      this.#watch?.disconnect();
      this.#watch = null;
      this.removeAttribute("data-offscreen");
      return;
    }
    if (this.#watch || typeof IntersectionObserver !== "function") return;
    this.#watch = new IntersectionObserver((entries) => {
      this.toggleAttribute("data-offscreen", !entries[entries.length - 1]!.isIntersecting);
    });
    this.#watch.observe(this);
  }

  #build(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", this.label ? "status" : null);
    setAttr(this, "aria-label", this.label || null);
    setAttr(this, "aria-hidden", this.label ? null : "true");
    if (this.dataset.shape === this.type) return;
    this.dataset.shape = this.type;
    this.replaceChildren(...(SKELETON_SHAPES[this.type] ?? SKELETON_SHAPES.line).map(bone));
  }
}

FpSkeleton.define();

/** Supported values of `FpSkeleton.type`. */
export type FpSkeletonType = FpSkeleton["type"];
