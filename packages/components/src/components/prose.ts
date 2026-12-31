/**
 * Registers `<fp-prose>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";

/**
 * Long-form content: articles, changelogs, Markdown output. Styles the
 * plain HTML inside it and never touches that markup.
 */
export class FpProse extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-prose";
}

FpProse.define();
