// Top-level build: font + text + params -> printable parts.
// Runs in a Web Worker in the app and in Node for tests.

import { parse, type Font } from 'opentype.js';
import type { CrossSection, ManifoldToplevel } from 'manifold-3d';
import { layoutName } from './layout';
import { buildLetterParts, letterShape, offset, Scope, type LetterShape, type WireChannel } from './solids';
import { LEDGE_THICKNESS, type BuildResult, type BuildWarning, type DesignParams, type PartMesh, type Vec2 } from './types';

export function parseFont(buffer: ArrayBuffer): Font {
  return parse(buffer);
}

export function validateParams(p: DesignParams, warnings: BuildWarning[]): DesignParams {
  const q = { ...p };
  if (q.back >= q.depth - 1) {
    q.back = Math.max(0.4, q.depth - 1);
    warnings.push({ level: 'warn', message: `Back thickness was reduced to ${q.back} mm so the shell stays open.` });
  }
  const maxRecess = q.depth - q.back - q.diffuserThickness - (q.lipWidth > 0 ? LEDGE_THICKNESS + 1 : 1);
  if (q.faceRecess > maxRecess) {
    q.faceRecess = Math.max(0, maxRecess);
    warnings.push({ level: 'warn', message: `Face recess was reduced to ${q.faceRecess.toFixed(1)} mm so the lip still fits above the back.` });
  }
  const room = q.depth - q.faceRecess - q.diffuserThickness - LEDGE_THICKNESS - q.lipWidth - q.back;
  if (q.lipWidth > 0 && room < 0) {
    warnings.push({ level: 'warn', message: 'The shell is too shallow for the lip and its chamfer. The chamfer was cut short.' });
  }
  if (q.lipWidth > 0 && q.rimWall > 0 && q.lipWidth < q.rimWall + q.tolerance + 0.4) {
    warnings.push({ level: 'info', message: 'The lip is narrower than the cup rim, so the lip hides behind the rim and only the face plate edge rests on it. That still works.' });
  }
  if (q.stepBack > q.depth - q.back - 1) {
    q.stepBack = Math.max(0, q.depth - q.back - 1);
    warnings.push({ level: 'warn', message: `Step back was reduced to ${q.stepBack} mm so each letter still overlaps the next.` });
  }
  if (q.rimHeight > q.faceRecess) q.rimHeight = q.faceRecess;
  if (q.wall < 0.8) warnings.push({ level: 'warn', message: 'Walls under 0.8 mm are 1 to 2 nozzle lines. Expect weak, light-leaking shells.' });
  return q;
}

export function buildDesign(
  wasm: ManifoldToplevel,
  font: Font,
  text: string,
  params: DesignParams,
  onProgress?: (done: number, total: number, char: string) => void,
): BuildResult {
  const t0 = performance.now();
  const warnings: BuildWarning[] = [];
  const p = validateParams(params, warnings);
  const { glyphs, missing } = layoutName(font, text, p);
  if (missing.length) {
    warnings.push({
      level: 'warn',
      message: `This font has no glyph for: ${Array.from(new Set(missing)).join(' ')}. Those characters show as empty boxes or are skipped.`,
    });
  }
  const parts: PartMesh[] = [];
  const scope = new Scope();
  try {
    // Pass 1: face and outline of every letter.
    const shapes: LetterShape[] = [];
    for (const g of glyphs) {
      const sh = letterShape(wasm, scope, g, p, warnings);
      if (sh) shapes.push(sh);
    }
    // Pass 2: neighbours. Letters only interact within their own line.
    const ctxs = shapes.map((shape) => ({ shape, covered: null as CrossSection | null, zBase: 0, channels: [] as WireChannel[] }));
    const lineIndex = new Map<number, number>();
    const prevInLine = new Map<number, number>();
    ctxs.forEach((c, i) => {
      const line = c.shape.glyph.line;
      const k = lineIndex.get(line) ?? 0;
      lineIndex.set(line, k + 1);
      c.zBase = -k * p.stepBack;
      const prev = prevInLine.get(line);
      prevInLine.set(line, i);
      if (prev === undefined) return;
      const a = ctxs[prev];
      const touch = scope.keep(wasm.CrossSection.intersection(a.shape.outline, c.shape.outline));
      const touching = !touch.isEmpty() && touch.area() > 1;
      if (!p.attach) {
        if (touching)
          warnings.push({
            level: 'warn',
            message: `"${a.shape.glyph.char}" and "${c.shape.glyph.char}" overlap. Turn on Attach letters or add letter spacing, or the parts collide.`,
          });
        return;
      }
      // earlier letters in this line that overlap this one
      const over: CrossSection[] = [];
      for (let j = 0; j < i; j++) {
        if (ctxs[j].shape.glyph.line !== line) continue;
        const t = scope.keep(wasm.CrossSection.intersection(ctxs[j].shape.outline, c.shape.outline));
        if (!t.isEmpty() && t.area() > 0.5) over.push(ctxs[j].shape.outline);
      }
      if (over.length) c.covered = over.length === 1 ? over[0] : scope.keep(wasm.CrossSection.union(over));
      if (!touching) {
        warnings.push({
          level: 'warn',
          message: `"${a.shape.glyph.char}" and "${c.shape.glyph.char}" do not touch, so no wire channel joins them. Use negative letter spacing.`,
        });
        return;
      }
      if (p.wireWidth > 0 && p.wireHeight > 0) {
        const litB = c.covered ? scope.keep(wasm.CrossSection.difference(c.shape.face, c.covered)) : c.shape.face;
        const ch = wireChannel(wasm, scope, a.shape, litB, c.shape, p);
        if (ch) {
          const wire = { section: ch, z0: a.zBase + p.back, z1: a.zBase + p.back + p.wireHeight };
          a.channels.push(wire);
          c.channels.push(wire);
        }
      }
    });
    // Pass 3: solids.
    for (const [i, c] of ctxs.entries()) {
      onProgress?.(i, ctxs.length, c.shape.glyph.char);
      try {
        for (const part of buildLetterParts(wasm, c, p, warnings)) {
          if (!part.manifold) warnings.push({ level: 'error', partId: part.id, message: `${part.label} is not watertight. Do not print it.` });
          parts.push(part);
        }
      } catch (e) {
        warnings.push({ level: 'error', message: `"${c.shape.glyph.char}" failed to build: ${(e as Error).message}` });
      }
    }
  } finally {
    scope.dispose();
  }
  onProgress?.(glyphs.length, glyphs.length, '');
  return { parts, warnings, ms: performance.now() - t0 };
}

/** Points of a region's boundary, for nearest-point search. */
function boundaryPoints(cs: CrossSection): Vec2[] {
  const out: Vec2[] = [];
  for (const poly of cs.toPolygons()) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i] as unknown as Vec2;
      const b = poly[(i + 1) % poly.length] as unknown as Vec2;
      out.push(a);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.floor(len / 1.5);
      for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
  }
  return out;
}

/**
 * Rectangular channel joining the lit areas of two attached letters at their closest points,
 * kept inside both outlines with a wall-thick skin so it never opens to the outside.
 */
function wireChannel(
  wasm: ManifoldToplevel,
  s: Scope,
  a: LetterShape,
  litB: CrossSection,
  b: LetterShape,
  p: DesignParams,
): CrossSection | null {
  const pa = boundaryPoints(a.face);
  const pb = boundaryPoints(litB);
  if (!pa.length || !pb.length) return null;
  let best = Infinity;
  let P: Vec2 = pa[0];
  let Q: Vec2 = pb[0];
  for (const u of pa)
    for (const v of pb) {
      const d = (u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2;
      if (d < best) {
        best = d;
        P = u;
        Q = v;
      }
    }
  let dx = Q[0] - P[0];
  let dy = Q[1] - P[1];
  let len = Math.hypot(dx, dy);
  if (len < 0.5) {
    const ca = a.face.bounds();
    const cb = litB.bounds();
    dx = (cb.min[0] + cb.max[0] - ca.min[0] - ca.max[0]) / 2;
    dy = (cb.min[1] + cb.max[1] - ca.min[1] - ca.max[1]) / 2;
    len = Math.hypot(dx, dy) || 1;
  }
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy * (p.wireWidth / 2);
  const ny = ux * (p.wireWidth / 2);
  const ext = 4; // reach into both cavities
  const p0: Vec2 = [P[0] - ux * ext, P[1] - uy * ext];
  const p1: Vec2 = [Q[0] + ux * ext, Q[1] + uy * ext];
  const rect: Vec2[] = [
    [p0[0] - nx, p0[1] - ny],
    [p1[0] - nx, p1[1] - ny],
    [p1[0] + nx, p1[1] + ny],
    [p0[0] + nx, p0[1] + ny],
  ];
  const rcs = s.keep(new wasm.CrossSection([rect] as any));
  const both = s.keep(wasm.CrossSection.union(a.outline, b.outline));
  const safe = offset(s, both, -Math.max(0.8, p.wall));
  const ch = s.keep(rcs.intersect(safe));
  return ch.isEmpty() ? null : ch;
}
