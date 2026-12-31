/**
 * Registers `<fp-text>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";

/**
 * Inline or block text in one of the type roles. Keeps its children as
 * authored, so links and inline code inside it stay intact.
 */
export class FpText extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-text";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["size", "weight", "tone", "code", "clip"];

  /** Type role, from caption up to display. @property */
  size: "caption" | "body" | "title" | "heading" | "display" = "body";
  /** Overrides the role's default weight. @property */
  weight: "" | "regular" | "medium" | "semibold" | "bold" = "";
  /** Text color role. @property */
  tone: "default" | "strong" | "muted" | "inactive" | "inverse" | "accent" | "success" | "error" =
    "default";
  /** Sets the text in CodexMono. @property */
  code: boolean = false;
  /** Truncates to one line with an ellipsis. @property */
  clip: boolean = false;
}

FpText.define();

/** Supported values of `FpText.size`. */
export type FpTextSize = FpText["size"];
/** Supported values of `FpText.weight`. */
export type FpTextWeight = FpText["weight"];
/** Supported values of `FpText.tone`. */
export type FpTextTone = FpText["tone"];
