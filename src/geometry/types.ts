// Shared geometry types. No React, no DOM.

export type Vec2 = [number, number];
export type Contour = Vec2[];

/** Design parameters, all lengths in millimetres. */
export interface DesignParams {
  letterHeight: number; // cap height of the visible letter face
  depth: number; // shell thickness front to back
  wall: number; // side wall thickness
  back: number; // back plate thickness
  letterSpacing: number; // extra gap added between letters
  lineSpacing: number; // gap between line 1 and line 2 (outer shell to outer shell)
  curveTolerance: number; // max deviation when flattening curves
  lipWidth: number; // ledge width, inward from the inner wall, that the diffuser rests on (0 = no lip)
  faceRecess: number; // distance from the shell's front edge down to the visible face of the diffuser
  diffuserThickness: number; // face plate thickness
  rimWall: number; // white cup wall rising from the face to the front edge (0 = flat plate)
  tolerance: number; // gap between diffuser and shell wall, per side
  rimHeight: number; // height of the cup wall above the face plate (capped at the face recess)
  cornerRadius: number; // rounds the convex corners of each letter (0 = font as drawn)
  border: number; // thick rounded outline around each letter (0 = thin wall that follows the letter)
  borderSmooth: number; // radius on the inside corners of the border
  attach: boolean; // letters overlap: each letter is cut where the one before it sits
  stepBack: number; // each letter sits this much further back than the one before it
  wireWidth: number; // width of the wire channel through a shared wall (0 = none)
  wireHeight: number; // height of that channel above the back plate
}

export const DEFAULT_PARAMS: DesignParams = {
  letterHeight: 150,
  depth: 50,
  wall: 2.0,
  back: 2.0,
  letterSpacing: 0,
  lineSpacing: 20,
  curveTolerance: 0.02,
  lipWidth: 2.5,
  faceRecess: 8,
  diffuserThickness: 1.2,
  rimWall: 1.26,
  tolerance: 0.2,
  rimHeight: 8,
  cornerRadius: 0,
  border: 0,
  borderSmooth: 3,
  attach: false,
  stepBack: 0,
  wireWidth: 14,
  wireHeight: 12,
};

/** Matches the user's Fusion model "Afiq Square Marquee LED v10" (measured from the STEP file). */
export const MARQUEE_PRESET: Partial<DesignParams> = {
  letterHeight: 133,
  depth: 50,
  back: 1,
  border: 10,
  borderSmooth: 3,
  cornerRadius: 0,
  attach: true,
  stepBack: 10,
  letterSpacing: 0,
  faceRecess: 19.6,
  diffuserThickness: 0.4,
  rimHeight: 10,
  rimWall: 1.2,
  tolerance: 0.3,
  lipWidth: 1.5,
  wireWidth: 16,
  wireHeight: 12,
};
/** Solid ledge thickness above the 45 degree chamfer. */
export const LEDGE_THICKNESS = 1.2;

/** Printer build volume and practical limits. */
export interface PrinterProfile {
  id: string;
  name: string;
  bed: { x: number; y: number; z: number };
  nozzle: number; // default nozzle diameter
  lineWidth: number; // default slicer line width
  layerHeight: number; // default layer height
  maxBedTemp: number;
  maxNozzleTemp: number;
  enclosed: boolean;
  bedSlinger: boolean;
  notes: string[];
}

/** One glyph laid out in sign space (mm, y up, origin at sign centre). */
export interface PlacedGlyph {
  index: number; // order in the name
  char: string;
  line: number;
  contours: Contour[]; // raw flattened font contours, already positioned
}

export type PartKind = 'shell' | 'diffuser';

/** Result of building one part. Mesh is in print orientation (back on z=0). */
export interface PartMesh {
  id: string;
  label: string;
  char: string;
  kind: PartKind;
  /** True when the print mesh is upside down vs the sign (diffuser printed face-down). */
  flipped: boolean;
  /** Where the part sits in sign space (applied to the mesh for preview). */
  offset: [number, number, number];
  positions: Float32Array; // xyz triplets, local coords, min corner at origin
  indices: Uint32Array;
  size: [number, number, number];
  volumeMm3: number;
  triangles: number;
  manifold: boolean;
  /** Convex hull of the XY footprint, local coords, for bed-fit checks. */
  hull: Vec2[];
}

export interface BuildWarning {
  level: 'info' | 'warn' | 'error';
  message: string;
  partId?: string;
}

export interface BuildResult {
  parts: PartMesh[];
  warnings: BuildWarning[];
  ms: number;
}
