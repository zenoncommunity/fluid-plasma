/**
 * Front-chain sibling circle packing and smallest enclosing circle, ported from
 * d3-hierarchy 3.1.3 (`src/pack/siblings.js`, `src/pack/enclose.js`,
 * `src/lcg.js`, `src/array.js`), https://github.com/d3/d3-hierarchy.
 *
 * @license
 * ISC License
 *
 * Copyright 2010-2026 Mike Bostock
 *
 * Permission to use, copy, modify, and/or distribute this software for any purpose
 * with or without fee is hereby granted, provided that the above copyright notice
 * and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
 * REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
 * FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
 * INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
 * OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
 * TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
 * THIS SOFTWARE.
 */

export interface PackCircle {
  x: number;
  y: number;
  r: number;
}

interface PackChainNode {
  circle: PackCircle;
  next: PackChainNode;
  previous: PackChainNode;
}

function packRandomSource(): () => number {
  let state = 1;
  return () => (state = (1_664_525 * state + 1_013_904_223) % 4_294_967_296) / 4_294_967_296;
}

function packShuffle<T>(items: T[], random: () => number): T[] {
  let length = items.length;
  while (length) {
    const i = (random() * length--) | 0;
    const held = items[length]!;
    items[length] = items[i]!;
    items[i] = held;
  }
  return items;
}

function packPlace(b: PackCircle, a: PackCircle, c: PackCircle): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  if (!d2) {
    c.x = a.x + c.r;
    c.y = a.y;
    return;
  }
  const a2 = (a.r + c.r) ** 2;
  const b2 = (b.r + c.r) ** 2;
  if (a2 > b2) {
    const x = (d2 + b2 - a2) / (2 * d2);
    const y = Math.sqrt(Math.max(0, b2 / d2 - x * x));
    c.x = b.x - x * dx - y * dy;
    c.y = b.y - x * dy + y * dx;
  } else {
    const x = (d2 + a2 - b2) / (2 * d2);
    const y = Math.sqrt(Math.max(0, a2 / d2 - x * x));
    c.x = a.x + x * dx - y * dy;
    c.y = a.y + x * dy + y * dx;
  }
}

function packIntersects(a: PackCircle, b: PackCircle): boolean {
  const dr = a.r + b.r - 1e-6;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dr > 0 && dr * dr > dx * dx + dy * dy;
}

function packScore({ circle: a, next }: PackChainNode): number {
  const b = next.circle;
  const ab = a.r + b.r;
  const dx = (a.x * b.r + b.x * a.r) / ab;
  const dy = (a.y * b.r + b.y * a.r) / ab;
  return dx * dx + dy * dy;
}

const packNodeOf = (circle: PackCircle): PackChainNode => {
  const node = { circle } as PackChainNode;
  node.next = node.previous = node;
  return node;
};

export function packSiblings(circles: PackCircle[]): number {
  const count = circles.length;
  if (!count) return 0;
  const random = packRandomSource();

  const first = circles[0]!;
  first.x = 0;
  first.y = 0;
  if (count === 1) return first.r;

  const second = circles[1]!;
  first.x = -second.r;
  second.x = first.r;
  second.y = 0;
  if (count === 2) return first.r + second.r;

  packPlace(second, first, circles[2]!);

  let a = packNodeOf(first);
  let b = packNodeOf(second);
  let c = packNodeOf(circles[2]!);
  a.next = c.previous = b;
  b.next = a.previous = c;
  c.next = b.previous = a;

  pack: for (let i = 3; i < count; ++i) {
    packPlace(a.circle, b.circle, circles[i]!);
    c = packNodeOf(circles[i]!);

    let j = b.next;
    let k = a.previous;
    let sj = b.circle.r;
    let sk = a.circle.r;
    do {
      if (sj <= sk) {
        if (packIntersects(j.circle, c.circle)) {
          b = j;
          a.next = b;
          b.previous = a;
          --i;
          continue pack;
        }
        sj += j.circle.r;
        j = j.next;
      } else {
        if (packIntersects(k.circle, c.circle)) {
          a = k;
          a.next = b;
          b.previous = a;
          --i;
          continue pack;
        }
        sk += k.circle.r;
        k = k.previous;
      }
    } while (j !== k.next);

    c.previous = a;
    c.next = b;
    a.next = b.previous = b = c;

    let best = packScore(a);
    while ((c = c.next) !== b) {
      const next = packScore(c);
      if (next < best) {
        a = c;
        best = next;
      }
    }
    b = a.next;
  }

  const front = [b.circle];
  for (let node = b.next; node !== b; node = node.next) front.push(node.circle);
  const outer = packEnclose(front, random);
  for (const circle of circles) {
    circle.x -= outer.x;
    circle.y -= outer.y;
  }
  return outer.r;
}

function packEnclose(circles: PackCircle[], random: () => number): PackCircle {
  const shuffled = packShuffle([...circles], random);
  let basis: PackCircle[] = [];
  let outer: PackCircle | undefined;
  let i = 0;
  while (i < shuffled.length) {
    const next = shuffled[i]!;
    if (outer && packEnclosesWeak(outer, next)) ++i;
    else {
      basis = packExtendBasis(basis, next);
      outer = packEncloseBasis(basis);
      i = 0;
    }
  }
  return outer!;
}

function packExtendBasis(basis: PackCircle[], p: PackCircle): PackCircle[] {
  if (packEnclosesWeakAll(p, basis)) return [p];
  for (const a of basis) {
    if (packEnclosesNot(p, a) && packEnclosesWeakAll(packEncloseBasis2(a, p), basis)) return [a, p];
  }
  for (let i = 0; i < basis.length - 1; ++i) {
    for (let j = i + 1; j < basis.length; ++j) {
      const a = basis[i]!;
      const b = basis[j]!;
      if (
        packEnclosesNot(packEncloseBasis2(a, b), p) &&
        packEnclosesNot(packEncloseBasis2(a, p), b) &&
        packEnclosesNot(packEncloseBasis2(b, p), a) &&
        packEnclosesWeakAll(packEncloseBasis3(a, b, p), basis)
      ) {
        return [a, b, p];
      }
    }
  }
  throw new Error("No enclosing circle");
}

function packEnclosesNot(a: PackCircle, b: PackCircle): boolean {
  const dr = a.r - b.r;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dr < 0 || dr * dr < dx * dx + dy * dy;
}

function packEnclosesWeak(a: PackCircle, b: PackCircle): boolean {
  const dr = a.r - b.r + Math.max(a.r, b.r, 1) * 1e-9;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dr > 0 && dr * dr > dx * dx + dy * dy;
}

const packEnclosesWeakAll = (a: PackCircle, basis: PackCircle[]): boolean =>
  basis.every((b) => packEnclosesWeak(a, b));

function packEncloseBasis(basis: PackCircle[]): PackCircle {
  const [a, b, c] = basis;
  if (c && b && a) return packEncloseBasis3(a, b, c);
  if (b && a) return packEncloseBasis2(a, b);
  return { x: a!.x, y: a!.y, r: a!.r };
}

function packEncloseBasis2(a: PackCircle, b: PackCircle): PackCircle {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dr = b.r - a.r;
  const length = Math.sqrt(dx * dx + dy * dy);
  return {
    x: (a.x + b.x + (dx / length) * dr) / 2,
    y: (a.y + b.y + (dy / length) * dr) / 2,
    r: (length + a.r + b.r) / 2,
  };
}

function packEncloseBasis3(a: PackCircle, b: PackCircle, c: PackCircle): PackCircle {
  const { x: x1, y: y1, r: r1 } = a;
  const { x: x2, y: y2, r: r2 } = b;
  const { x: x3, y: y3, r: r3 } = c;
  const a2 = x1 - x2;
  const a3 = x1 - x3;
  const b2 = y1 - y2;
  const b3 = y1 - y3;
  const c2 = r2 - r1;
  const c3 = r3 - r1;
  const d1 = x1 * x1 + y1 * y1 - r1 * r1;
  const d2 = d1 - x2 * x2 - y2 * y2 + r2 * r2;
  const d3 = d1 - x3 * x3 - y3 * y3 + r3 * r3;
  const ab = a3 * b2 - a2 * b3;
  const xa = (b2 * d3 - b3 * d2) / (ab * 2) - x1;
  const xb = (b3 * c2 - b2 * c3) / ab;
  const ya = (a3 * d2 - a2 * d3) / (ab * 2) - y1;
  const yb = (a2 * c3 - a3 * c2) / ab;
  const qa = xb * xb + yb * yb - 1;
  const qb = 2 * (r1 + xa * xb + ya * yb);
  const qc = xa * xa + ya * ya - r1 * r1;
  const r = -(Math.abs(qa) > 1e-6 ? (qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa) : qc / qb);
  return { x: x1 + xa + xb * r, y: y1 + ya + yb * r, r };
}
