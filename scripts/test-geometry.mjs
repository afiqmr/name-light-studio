// Node smoke test for the geometry module: builds a name, checks watertightness,
// writes STL files to the folder given as argv[2].
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import Module from 'manifold-3d';
import { buildDesign, parseFont } from '../.test-build/engine.js';
import { meshToStl } from '../.test-build/stl.js';
import { PRINTERS, fitOnBed } from '../.test-build/printers.js';
import { DEFAULT_PARAMS, MARQUEE_PRESET } from '../.test-build/types.js';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const wasm = await Module();
wasm.setup();
const fonts = {
  montserrat: 'node_modules/@fontsource/montserrat/files/montserrat-latin-800-normal.woff',
  pacifico: 'node_modules/@fontsource/pacifico/files/pacifico-latin-400-normal.woff',
  dancing: 'node_modules/@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff',
  marquee: 'node_modules/@fontsource/fredoka/files/fredoka-latin-700-normal.woff',
};
for (const [name, file] of Object.entries(fonts)) {
  const b = readFileSync(file);
  const font = parseFont(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const params = name === 'dancing' ? { ...DEFAULT_PARAMS, rimWall: 0, faceRecess: 2 } : name === 'marquee' ? { ...DEFAULT_PARAMS, ...MARQUEE_PRESET } : DEFAULT_PARAMS;
  const res = buildDesign(wasm, font, name === 'montserrat' ? 'AFIQ\nSara' : name === 'marquee' ? 'AFIQ' : 'Afiq', params);
  console.log(`\n${name}: ${res.parts.length} parts in ${res.ms.toFixed(0)} ms`);
  for (const w of res.warnings) console.log('  warning:', w.level, w.message);
  for (const part of res.parts) {
    const fit = fitOnBed(part.hull, part.size[2], PRINTERS[0], 3);
    // independent watertight check: every directed edge has exactly one opposite
    const edges = new Map();
    const I = part.indices;
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = I[t + k], b = I[t + (k + 1) % 3];
      edges.set(a + ',' + b, (edges.get(a + ',' + b) || 0) + 1);
    }
    let bad = 0;
    for (const [key, n] of edges) { const [a, b] = key.split(','); if (n !== 1 || edges.get(b + ',' + a) !== 1) bad++; }
    console.log(`  ${part.label.padEnd(10)} ${part.size.map(v => v.toFixed(1)).join(' x ')} mm  vol ${(part.volumeMm3 / 1000).toFixed(1)} cm3  tris ${part.triangles}  manifold=${part.manifold} edgeCheck=${bad === 0 ? 'ok' : bad + ' bad'}  A1 fit=${fit.fits} @${fit.angleDeg}deg  at ${part.offset.map(v => v.toFixed(1)).join(',')}`);
    writeFileSync(`${out}/${name}-${part.id}.stl`, Buffer.from(meshToStl(part.positions, part.indices, part.label)));
  }
}
