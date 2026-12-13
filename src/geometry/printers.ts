// Printer profiles and bed-fit checks.

import type { PrinterProfile, Vec2 } from './types';

export const PRINTERS: PrinterProfile[] = [
  {
    id: 'bambu-a1',
    name: 'Bambu Lab A1',
    bed: { x: 256, y: 256, z: 256 },
    nozzle: 0.4,
    lineWidth: 0.42,
    layerHeight: 0.2,
    maxBedTemp: 100,
    maxNozzleTemp: 300,
    enclosed: false,
    bedSlinger: true,
    notes: [
      'Build volume 256 × 256 × 256 mm.',
      'Open frame: PLA, PETG and TPU print well. ABS and ASA warp without an enclosure.',
      'Bed moves on Y (bed slinger). Shells lie flat back-down, so height stays low and wobble is not an issue.',
      'Hot bed max 100 °C, nozzle max 300 °C.',
      'Default 0.4 mm nozzle prints 0.42 mm lines. Walls in multiples of 0.42 mm (1.68, 2.10, 2.52) slice cleanest.',
    ],
  },
  {
    id: 'bambu-a1-mini',
    name: 'Bambu Lab A1 mini',
    bed: { x: 180, y: 180, z: 180 },
    nozzle: 0.4,
    lineWidth: 0.42,
    layerHeight: 0.2,
    maxBedTemp: 80,
    maxNozzleTemp: 300,
    enclosed: false,
    bedSlinger: true,
    notes: [
      'Build volume 180 × 180 × 180 mm.',
      'Open frame: PLA, PETG and TPU only in practice.',
      'Hot bed max 80 °C.',
    ],
  },
  {
    id: 'custom',
    name: 'Custom 220 × 220',
    bed: { x: 220, y: 220, z: 250 },
    nozzle: 0.4,
    lineWidth: 0.42,
    layerHeight: 0.2,
    maxBedTemp: 100,
    maxNozzleTemp: 260,
    enclosed: false,
    bedSlinger: true,
    notes: ['Generic 220 × 220 × 250 mm printer.'],
  },
];

export interface FitResult {
  fits: boolean;
  angleDeg: number; // rotation about Z that makes it fit (or best try)
  footprint: [number, number]; // w, h after rotation
  overX: number;
  overY: number;
  overZ: number;
}

/**
 * Check if a part footprint (convex hull) fits the bed with a margin,
 * trying rotations about Z in 1 degree steps, like a slicer's auto-arrange.
 */
export function fitOnBed(hull: Vec2[], height: number, p: PrinterProfile, margin: number): FitResult {
  const W = p.bed.x - 2 * margin;
  const H = p.bed.y - 2 * margin;
  let best: FitResult | null = null;
  for (let deg = 0; deg < 180; deg += 1) {
    const r = (deg * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of hull) {
      const rx = x * c - y * s;
      const ry = x * s + y * c;
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
    }
    const w = maxX - minX;
    const h = maxY - minY;
    const overX = Math.max(0, w - W);
    const overY = Math.max(0, h - H);
    const res: FitResult = {
      fits: overX === 0 && overY === 0,
      angleDeg: deg,
      footprint: [w, h],
      overX,
      overY,
      overZ: Math.max(0, height - p.bed.z),
    };
    if (res.fits && res.overZ === 0) return res;
    if (!best || overX + overY < best.overX + best.overY) best = res;
  }
  best!.fits = false;
  return best!;
}
