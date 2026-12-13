// Solid modelling with manifold-3d. Every Manifold op returns a watertight
// mesh by construction. 2D offsetting runs on manifold's CrossSection, which
// is built on Clipper2.

import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { convexHull, signedArea } from './flatten';
import {
  LEDGE_THICKNESS,
  type BuildWarning,
  type DesignParams,
  type PartKind,
  type PartMesh,
  type PlacedGlyph,
  type Vec2,
} from './types';

/** Round-join quality: ~2.5 degree steps, edges no shorter than 0.08 mm. */
const ROUND = { minAngle: 2.5, minEdgeLength: 0.08 };

/** Small helper that deletes every WASM object it created when done. */
export class Scope {
  private items: { delete(): void }[] = [];
  keep<T extends { delete(): void }>(x: T): T {
    this.items.push(x);
    return x;
  }
  dispose() {
    for (const x of this.items) x.delete();
    this.items = [];
  }
}

/** Clean font contours into one simple region (non-zero fill, like fonts). */
export function glyphFace(wasm: ManifoldToplevel, g: PlacedGlyph): CrossSection {
  const raw = wasm.CrossSection.nonZero(g.contours as any);
  const clean = raw.simplify(0.002);
  raw.delete();
  return clean;
}

export function offset(s: Scope, cs: CrossSection, d: number): CrossSection {
  const o = s.keep(cs.offset(d, 'Round', 2, ROUND));
  return s.keep(o.simplify(0.002));
}

/** Turn a solid into a PartMesh: optional 180 degree flip about X, min corner moved to the origin. */
function toPart(
  m: Manifold,
  flip: boolean,
  meta: { id: string; label: string; char: string; kind: PartKind },
): PartMesh {
  const signBox = m.boundingBox();
  const printSolid = flip ? m.rotate([180, 0, 0]) : m;
  const status = printSolid.status();
  const bb = printSolid.boundingBox();
  const volume = printSolid.volume();
  const mesh = printSolid.getMesh();
  if (flip) printSolid.delete();

  const [minX, minY, minZ] = bb.min;
  const n = mesh.numProp;
  const vp = mesh.vertProperties;
  const vCount = vp.length / n;
  const positions = new Float32Array(vCount * 3);
  const pts: Vec2[] = new Array(vCount);
  for (let i = 0; i < vCount; i++) {
    const x = vp[i * n] - minX;
    const y = vp[i * n + 1] - minY;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = vp[i * n + 2] - minZ;
    pts[i] = [x, y];
  }
  const indices = new Uint32Array(mesh.triVerts);
  return {
    ...meta,
    flipped: flip,
    offset: [signBox.min[0], signBox.min[1], signBox.min[2]],
    positions,
    indices,
    size: [bb.max[0] - minX, bb.max[1] - minY, bb.max[2] - minZ],
    volumeMm3: volume,
    triangles: indices.length / 3,
    manifold: status === 'NoError',
    hull: convexHull(pts),
  };
}

/** Keep only the outer boundaries of a region, so letter counters become solid. */
function fillHoles(wasm: ManifoldToplevel, s: Scope, cs: CrossSection): CrossSection {
  const outers = cs.toPolygons().filter((poly) => signedArea(poly as Vec2[]) > 0);
  if (outers.length === 0) return cs;
  return s.keep(new wasm.CrossSection(outers as any));
}

/** Letter face and outer outline in sign space, before neighbours are considered. */
export interface LetterShape {
  glyph: PlacedGlyph;
  face: CrossSection; // the lit area (font outline, optionally with rounded corners)
  outline: CrossSection; // outside edge of the shell
  key: string;
}

/** Face and outline for one glyph. Objects are owned by the given scope. */
export function letterShape(
  wasm: ManifoldToplevel,
  s: Scope,
  g: PlacedGlyph,
  p: DesignParams,
  warnings: BuildWarning[],
): LetterShape | null {
  const key = `L${g.index + 1}-${g.char}`;
  let face = s.keep(glyphFace(wasm, g));
  if (face.isEmpty()) {
    warnings.push({ level: 'warn', partId: key, message: `"${g.char}" has an outline that could not be cleaned into a solid shape. It was skipped.` });
    return null;
  }
  if (p.cornerRadius > 0) {
    // opening: shrink then grow by the same radius rounds every convex corner
    const rounded = offset(s, offset(s, face, -p.cornerRadius), p.cornerRadius);
    if (rounded.isEmpty() || rounded.area() < face.area() * 0.7) {
      warnings.push({ level: 'warn', partId: key, message: `"${g.char}": a ${p.cornerRadius} mm corner radius eats thin strokes. Rounding was skipped for this letter.` });
    } else face = rounded;
  }
  let outline: CrossSection;
  if (p.border > p.wall) {
    const r = Math.max(0, p.borderSmooth);
    // closing: grow past the border then shrink back rounds the inside corners
    outline = r > 0 ? offset(s, offset(s, face, p.border + r), -r) : offset(s, face, p.border);
    outline = fillHoles(wasm, s, outline);
  } else {
    outline = offset(s, face, p.wall);
  }
  return { glyph: g, face, outline, key };
}

/** A wire channel cut through the wall shared by two attached letters. */
export interface WireChannel {
  section: CrossSection; // footprint in sign space
  z0: number; // sign-space bottom
  z1: number; // sign-space top
}

export interface LetterContext {
  shape: LetterShape;
  /** Union of the outlines of earlier letters this one tucks behind (attach mode). */
  covered: CrossSection | null;
  /** How far back this letter sits (sign space z of its back face). */
  zBase: number;
  channels: WireChannel[];
}

/** Build the shell (with lip) and the diffuser cup for one letter. */
export function buildLetterParts(
  wasm: ManifoldToplevel,
  ctx: LetterContext,
  p: DesignParams,
  warnings: BuildWarning[],
): PartMesh[] {
  const { CrossSection, Manifold } = wasm;
  const s = new Scope();
  const { glyph: g, face, outline, key: base } = ctx.shape;
  try {
    // Attach mode: the parts of this letter that sit under an earlier letter are cut away,
    // except a short tab below the earlier letter's back, which keeps the cavity closed.
    const covered = ctx.covered;
    const faceLit = covered ? s.keep(CrossSection.difference(face, covered)) : face;
    const outerLit = covered ? s.keep(CrossSection.difference(outline, covered)) : outline;
    if (faceLit.isEmpty() || faceLit.area() < 1) {
      warnings.push({ level: 'warn', partId: base, message: `"${g.char}" is hidden behind the letter before it. Add letter spacing.` });
      return [];
    }
    const tab = covered && p.stepBack > 0 ? Math.min(p.stepBack, p.depth - p.back - 1) : 0;

    // ---- shell: outer wall + back, open front
    let body: Manifold;
    if (tab > 0) {
      body = s.keep(
        Manifold.union([
          s.keep(outline.extrude(tab)),
          s.keep(s.keep(outerLit.extrude(p.depth - tab)).translate(0, 0, tab)),
        ]),
      );
    } else body = s.keep(outerLit.extrude(p.depth));
    const holes: Manifold[] = [];
    if (tab > p.back) holes.push(s.keep(s.keep(face.extrude(tab - p.back + 0.01)).translate(0, 0, p.back)));
    const zLit = Math.max(p.back, tab);
    holes.push(s.keep(s.keep(faceLit.extrude(p.depth - zLit + 1)).translate(0, 0, zLit)));
    for (const ch of ctx.channels) {
      const z0 = ch.z0 - ctx.zBase;
      const z1 = ch.z1 - ctx.zBase;
      if (z1 <= 0 || z0 >= p.depth) continue;
      const lo = Math.max(p.back, z0);
      holes.push(s.keep(s.keep(ch.section.extrude(z1 - lo)).translate(0, 0, lo)));
    }
    let shell = s.keep(body.subtract(s.keep(Manifold.union(holes))));

    // ---- lip: flat ledge, with a 45 degree stepped chamfer underneath so it prints without supports
    const zFace = p.depth - p.faceRecess; // visible face surface
    const zTop = zFace - p.diffuserThickness; // top of the lip = underside of the face plate
    if (p.lipWidth > 0) {
      const pieces: Manifold[] = [];
      const ring = (w: number) => s.keep(CrossSection.difference(faceLit, offset(s, faceLit, -w)));
      pieces.push(s.keep(s.keep(ring(p.lipWidth).extrude(LEDGE_THICKNESS)).translate(0, 0, zTop - LEDGE_THICKNESS)));
      const steps = Math.max(2, Math.ceil(p.lipWidth / 0.5));
      const stepH = p.lipWidth / steps;
      for (let k = 1; k < steps; k++) {
        const z = zTop - LEDGE_THICKNESS - k * stepH;
        if (z < Math.max(p.back, tab)) break;
        pieces.push(s.keep(s.keep(ring(p.lipWidth * (1 - k / steps)).extrude(stepH)).translate(0, 0, z)));
      }
      shell = s.keep(Manifold.union([shell, ...pieces]));
      const inner = offset(s, faceLit, -p.lipWidth);
      if (inner.isEmpty() || inner.area() < faceLit.area() * 0.15) {
        warnings.push({
          level: 'warn',
          partId: base,
          message: `"${g.char}": the ${p.lipWidth} mm lip covers most of the stroke. Little light gets through. Use a narrower lip or a taller letter.`,
        });
      }
    }

    // ---- diffuser cup: face plate inset by the tolerance, rim wall rising toward the front.
    // Prints in this orientation: face on the bed, rim pointing up.
    const cupOuter = offset(s, faceLit, -p.tolerance);
    let diffuser = s.keep(s.keep(cupOuter.extrude(p.diffuserThickness)).translate(0, 0, zTop));
    const rimH = Math.min(p.rimHeight, p.faceRecess);
    if (p.rimWall > 0 && rimH > 0.2) {
      const rimRing = s.keep(CrossSection.difference(cupOuter, offset(s, cupOuter, -p.rimWall)));
      if (!rimRing.isEmpty()) {
        const rim = s.keep(s.keep(rimRing.extrude(rimH + 0.01)).translate(0, 0, zFace - 0.01));
        diffuser = s.keep(Manifold.union([diffuser, rim]));
      }
    }

    if (ctx.zBase !== 0) {
      shell = s.keep(shell.translate(0, 0, ctx.zBase));
      diffuser = s.keep(diffuser.translate(0, 0, ctx.zBase));
    }
    return [
      toPart(shell, false, { id: `${base}-shell`, label: `${g.char} shell`, char: g.char, kind: 'shell' }),
      toPart(diffuser, false, { id: `${base}-diffuser`, label: `${g.char} diffuser`, char: g.char, kind: 'diffuser' }),
    ];
  } finally {
    s.dispose();
  }
}
