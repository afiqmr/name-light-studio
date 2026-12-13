// Lay out a 1 or 2 line name with opentype.js. Output is in millimetres,
// y up, and the whole sign is centred on the origin.

import type { Font } from 'opentype.js';
import { flattenCommands } from './flatten';
import type { Contour, DesignParams, PlacedGlyph } from './types';

/** Cap height in font units: OS/2 value, else the height of "H". */
export function capHeightUnits(font: Font): number {
  const os2 = (font.tables as Record<string, any>).os2;
  if (os2 && os2.sCapHeight > 0) return os2.sCapHeight;
  const h = font.charToGlyph('H');
  const bb = h.getBoundingBox();
  if (bb.y2 > 0) return bb.y2;
  return font.unitsPerEm * 0.7;
}

export interface LayoutResult {
  glyphs: PlacedGlyph[];
  missing: string[];
}

export function layoutName(font: Font, text: string, p: DesignParams): LayoutResult {
  const lines = text
    .split(/\r?\n/)
    .slice(0, 2)
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l, i) => l.length > 0 || i === 0);

  const unitsToMm = p.letterHeight / capHeightUnits(font);
  const fontSize = font.unitsPerEm * unitsToMm; // opentype paths are scaled by fontSize/unitsPerEm
  // opentype paths are y-down, tolerance is applied after scaling.
  const tol = Math.max(0.002, p.curveTolerance);
  const missing: string[] = [];

  type Line = { glyphs: PlacedGlyph[]; width: number; minY: number; maxY: number };
  const built: Line[] = [];
  let index = 0;

  lines.forEach((line, li) => {
    const glyphs = font.stringToGlyphs(line);
    let x = 0;
    const placed: PlacedGlyph[] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const chars = Array.from(line);
    glyphs.forEach((g, gi) => {
      const ch = chars[gi] ?? '?';
      if (g.index === 0 && ch.trim() !== '') missing.push(ch);
      const path = g.getPath(x, 0, fontSize);
      // flip y so it points up
      const contours: Contour[] = flattenCommands(path.commands as any, tol).map((c) =>
        c.map(([cx, cy]) => [cx, -cy] as [number, number]),
      );
      if (contours.length > 0) {
        for (const c of contours)
          for (const [cx, cy] of c) {
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;
          }
        placed.push({ index: index++, char: ch, line: li, contours });
      }
      let adv = (g.advanceWidth ?? 0) * unitsToMm;
      const next = glyphs[gi + 1];
      if (next) adv += font.getKerningValue(g, next) * unitsToMm;
      // spacing applies only between visible letters
      if (ch.trim() !== '') adv += p.letterSpacing;
      x += adv;
    });
    if (placed.length === 0) {
      minX = maxX = 0;
      minY = 0;
      maxY = p.letterHeight;
    }
    // centre horizontally
    const cx = (minX + maxX) / 2;
    for (const g of placed) g.contours = g.contours.map((c) => c.map(([a, b]) => [a - cx, b] as [number, number]));
    built.push({ glyphs: placed, width: maxX - minX, minY, maxY });
  });

  // stack lines: line 1 on top, gap measured between outer shells
  const outer = Math.max(p.wall, p.border);
  let y = 0;
  const offsets: number[] = [];
  built.forEach((l, i) => {
    if (i === 0) {
      offsets.push(0);
      y = l.minY - outer;
    } else {
      const shift = y - p.lineSpacing - (l.maxY + outer);
      offsets.push(shift);
      y = l.minY + shift - outer;
    }
  });
  // centre vertically
  const top = built[0].maxY + outer;
  const midY = (top + y) / 2;
  const glyphs: PlacedGlyph[] = [];
  built.forEach((l, i) => {
    const dy = offsets[i] - midY;
    for (const g of l.glyphs) {
      g.contours = g.contours.map((c) => c.map(([a, b]) => [a, b + dy] as [number, number]));
      glyphs.push(g);
    }
  });
  return { glyphs, missing };
}
