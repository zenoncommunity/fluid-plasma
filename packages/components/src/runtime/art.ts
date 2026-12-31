import { svgNode } from "./chart.ts";
import { setAttr } from "./parts.ts";

/** SVG path geometry and paint settings. */
export interface ArtShape {
  /** SVG path data. */
  readonly d: string;
  /** Interior paint. */
  readonly fill?: string;
  /** Outline paint. */
  readonly stroke?: string;
  /** Width of the outline. */
  readonly strokeWidth?: number;
  /** Stroke dash pattern. */
  readonly dash?: string;
  /** Starting offset into the dash pattern. */
  readonly dashOffset?: number;
  /** Line cap style. */
  readonly cap?: "round" | "square";
  /** Line join style. */
  readonly join?: "round" | "bevel";
  /** Uses even-odd winding for filled regions. */
  readonly evenOdd?: boolean;
  /** Opacity from zero to one. */
  readonly opacity?: number;
}

const text = (value: number | string | undefined): string | null =>
  value === undefined ? null : String(value);

export function ensureArt(host: Element, viewBox: string): SVGSVGElement {
  let svg = host.querySelector<SVGSVGElement>(":scope > svg");
  if (!svg) {
    svg = svgNode("svg", "art");
    svg.setAttribute("aria-hidden", "true");
    host.append(svg);
  }
  setAttr(svg, "viewBox", viewBox);
  return svg;
}

export function drawShapes(parent: Element, shapes: readonly ArtShape[]): void {
  const paths = [...parent.querySelectorAll<SVGPathElement>(":scope > path")];
  for (const extra of paths.splice(shapes.length)) extra.remove();
  while (paths.length < shapes.length) paths.push(parent.appendChild(svgNode("path", "shape")));
  shapes.forEach((shape, i) => {
    const node = paths[i]!;
    setAttr(node, "d", shape.d);
    const fill = shape.fill ?? "none";
    if (node.style.fill !== fill) node.style.fill = fill;
    const stroke = shape.stroke ?? "";
    if (node.style.stroke !== stroke) node.style.stroke = stroke;
    setAttr(node, "stroke-width", text(shape.strokeWidth));
    setAttr(node, "stroke-dasharray", text(shape.dash));
    setAttr(node, "stroke-dashoffset", text(shape.dashOffset));
    setAttr(node, "stroke-linecap", text(shape.cap));
    setAttr(node, "stroke-linejoin", text(shape.join));
    setAttr(node, "fill-rule", shape.evenOdd ? "evenodd" : null);
    setAttr(node, "opacity", text(shape.opacity));
  });
}
