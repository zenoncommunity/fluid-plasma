/**
 * Squarified treemap layout, ported from Bklit UI (commit
 * a71feb4cd05a830388902c2e16de6d6e0a2345ec).
 *
 * @license
 * MIT License
 *
 * Copyright (c) 2026 uixmat
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

export interface ChartBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function squarifyWorstAspect(
  minArea: number,
  maxArea: number,
  rowArea: number,
  side: number,
): number {
  const side2 = side * side;
  const area2 = rowArea * rowArea;
  return Math.max((side2 * maxArea) / area2, area2 / (side2 * minArea));
}

export function squarify(weights: readonly number[], frame: ChartBounds): ChartBounds[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const scale = total > 0 ? (frame.width * frame.height) / total : 0;
  const areas = weights.map((weight) => weight * scale);
  const result: ChartBounds[] = [];
  let { x, y, width, height } = frame;
  let index = 0;
  while (index < areas.length) {
    const side = Math.min(width, height);
    let count = 1;
    let rowArea = areas[index]!;
    let rowMin = rowArea;
    let rowMax = rowArea;
    let worst = squarifyWorstAspect(rowMin, rowMax, rowArea, side);
    while (index + count < areas.length) {
      const next = areas[index + count]!;
      const nextMin = next < rowMin ? next : rowMin;
      const nextMax = next > rowMax ? next : rowMax;
      const nextArea = rowArea + next;
      const nextWorst = squarifyWorstAspect(nextMin, nextMax, nextArea, side);
      if (nextWorst > worst) break;
      count++;
      rowArea = nextArea;
      rowMin = nextMin;
      rowMax = nextMax;
      worst = nextWorst;
    }
    const thickness = side > 0 ? rowArea / side : 0;
    let offset = 0;
    for (let i = 0; i < count; i++) {
      const area = areas[index + i]!;
      const length = thickness > 0 ? area / thickness : 0;
      result.push(
        width >= height
          ? { x, y: y + offset, width: thickness, height: length }
          : { x: x + offset, y, width: length, height: thickness },
      );
      offset += length;
    }
    if (width >= height) {
      x += thickness;
      width -= thickness;
    } else {
      y += thickness;
      height -= thickness;
    }
    index += count;
  }
  return result;
}
