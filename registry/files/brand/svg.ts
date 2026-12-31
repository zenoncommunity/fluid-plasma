export interface FpBrandMark {
  readonly name: string;
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly viewBox: string;
  readonly fillRule: "nonzero" | "evenodd";
  readonly path: string;
}

export interface FpBrandSvgOptions {
  /** Accessible name. Without it the svg is presentational. */
  readonly label?: string;
}

const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

function escapeAttr(value: string): string {
  return value.replace(/[&<>"]/g, (char) => ESCAPES[char]!);
}

/**
 * Serializes a brand mark to an inline svg that paints in `currentColor`.
 * The svg carries no width or height, so size it from CSS; the viewBox keeps the ratio.
 */
export function brandSvg(mark: FpBrandMark, options: FpBrandSvgOptions = {}): string {
  const label = options.label?.trim();
  const a11y = label ? `role="img" aria-label="${escapeAttr(label)}"` : 'aria-hidden="true"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${escapeAttr(mark.viewBox)}" fill="currentColor" ${a11y}><path fill-rule="${escapeAttr(mark.fillRule)}" d="${escapeAttr(mark.path)}"/></svg>`;
}
