const CLAMP =
  /clamp\(\s*([\d.]+)rem\s*,\s*(-?[\d.]+)rem\s*\+\s*(-?[\d.]+)vw\s*,\s*([\d.]+)rem\s*\)/;

export interface ClampParts {
  min: number;
  base: number;
  slope: number;
  max: number;
}

export function parseClamp(expression: string): ClampParts | null {
  const match = CLAMP.exec(expression);
  if (!match) return null;
  const [min, base, slope, max] = match.slice(1).map(Number) as [number, number, number, number];
  return { min, base, slope, max };
}

export function evalClamp(parts: ClampParts, width: number, rootPx = 16): number {
  const preferred = parts.base * rootPx + (parts.slope / 100) * width;
  return Math.max(parts.min * rootPx, Math.min(preferred, parts.max * rootPx));
}

export function fluidPx(expression: string, width: number, rootPx = 16): number | null {
  const parts = parseClamp(expression);
  return parts ? evalClamp(parts, width, rootPx) : null;
}

export function fluidWidths(expression: string, rootPx = 16): { min: number; max: number } | null {
  const parts = parseClamp(expression);
  if (!parts || !parts.slope) return null;
  const widthAt = (rem: number) =>
    Math.round(((rem - parts.base) * rootPx * 100) / parts.slope / 10) * 10;
  return { min: widthAt(parts.min), max: widthAt(parts.max) };
}
