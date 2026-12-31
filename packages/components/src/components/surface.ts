/**
 * Registers `<fp-surface>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";

/**
 * A borderless panel: an ink fill, or one of the orbit elevations.
 *
 * Anatomy from `10.03 Surface` in `design/fluid-plasma.figcraft`.
 */
export class FpSurface extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-surface";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["surface", "orbit", "radius"];

  /** `ink` is the dark fill with the top light; `orbit` follows the elevation. @property */
  surface: "ink" | "orbit" = "orbit";
  /** Elevation when `surface="orbit"`, from -1 (inset) to 3 (overlay). @property */
  orbit: "-1" | "0" | "1" | "2" | "3" = "1";
  /** Corner radius step. @property */
  radius: "s" | "m" | "l" | "xl" = "l";
}

FpSurface.define();

/** Supported values of `FpSurface.surface`. */
export type FpSurfaceKind = FpSurface["surface"];
/** Supported values of `FpSurface.orbit`. */
export type FpSurfaceOrbit = FpSurface["orbit"];
/** Supported values of `FpSurface.radius`. */
export type FpSurfaceRadius = FpSurface["radius"];
