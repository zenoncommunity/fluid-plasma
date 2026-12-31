export function pxBounds(value) {
  const match = /clamp\(([\d.]+)rem,[^,]+,\s*([\d.]+)rem\)/.exec(value);
  if (!match) return null;
  const round = (rem) => Math.round(Number(rem) * 16 * 10) / 10;
  return { min: round(match[1]), max: round(match[2]) };
}

export function pxRange(value) {
  const bounds = pxBounds(value);
  if (!bounds) return value;
  return `${bounds.min} to ${bounds.max}px`;
}
