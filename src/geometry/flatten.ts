// Convert opentype.js path commands into closed polygons with tolerance-based
// curve subdivision. The output error stays under `tol` (same units as input).

import type { Contour, Vec2 } from './types';

export interface PathCommand {
  type: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

const MAX_SEGMENTS = 512;

function segmentsFor(dd: number, tol: number): number {
  // Max distance between a curve and its chord-polyline with n equal steps is
  // bounded by dd / (8 n^2), where dd bounds the second derivative.
  if (dd <= 0) return 1;
  return Math.min(MAX_SEGMENTS, Math.max(1, Math.ceil(Math.sqrt(dd / (8 * tol)))));
}

export function flattenCommands(commands: PathCommand[], tol: number): Contour[] {
  const contours: Contour[] = [];
  let cur: Contour = [];
  let px = 0;
  let py = 0;
  let sx = 0;
  let sy = 0;

  const close = () => {
    if (cur.length >= 3) {
      const a = cur[0];
      const b = cur[cur.length - 1];
      if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) cur.pop();
      if (cur.length >= 3) contours.push(cur);
    }
    cur = [];
  };

  for (const c of commands) {
    switch (c.type) {
      case 'M':
        close();
        px = sx = c.x!;
        py = sy = c.y!;
        cur.push([px, py]);
        break;
      case 'L':
        px = c.x!;
        py = c.y!;
        cur.push([px, py]);
        break;
      case 'Q': {
        const ddx = px - 2 * c.x1! + c.x!;
        const ddy = py - 2 * c.y1! + c.y!;
        const n = segmentsFor(2 * Math.hypot(ddx, ddy), tol);
        for (let i = 1; i <= n; i++) {
          const t = i / n;
          const u = 1 - t;
          cur.push([
            u * u * px + 2 * u * t * c.x1! + t * t * c.x!,
            u * u * py + 2 * u * t * c.y1! + t * t * c.y!,
          ]);
        }
        px = c.x!;
        py = c.y!;
        break;
      }
      case 'C': {
        const d1 = Math.hypot(px - 2 * c.x1! + c.x2!, py - 2 * c.y1! + c.y2!);
        const d2 = Math.hypot(c.x1! - 2 * c.x2! + c.x!, c.y1! - 2 * c.y2! + c.y!);
        const n = segmentsFor(6 * Math.max(d1, d2), tol);
        for (let i = 1; i <= n; i++) {
          const t = i / n;
          const u = 1 - t;
          const a = u * u * u;
          const b = 3 * u * u * t;
          const d = 3 * u * t * t;
          const e = t * t * t;
          cur.push([
            a * px + b * c.x1! + d * c.x2! + e * c.x!,
            a * py + b * c.y1! + d * c.y2! + e * c.y!,
          ]);
        }
        px = c.x!;
        py = c.y!;
        break;
      }
      case 'Z':
        px = sx;
        py = sy;
        close();
        break;
    }
  }
  close();
  return contours;
}

export function signedArea(c: Contour): number {
  let a = 0;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    a += (c[j][0] - c[i][0]) * (c[j][1] + c[i][1]);
  }
  return a / 2;
}

/** Andrew's monotone chain convex hull. */
export function convexHull(points: Vec2[]): Vec2[] {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o: Vec2, a: Vec2, b: Vec2) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}
