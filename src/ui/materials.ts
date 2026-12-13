// Shell finishes for the preview: solid colours and wood-PLA looks.
import * as THREE from 'three';

export interface Finish {
  name: string;
  hex: string;
  wood?: boolean;
}

export const SOLID_FINISHES: Finish[] = [
  { name: 'Terracotta', hex: '#c8642d' },
  { name: 'Snow', hex: '#f1f1f1' },
  { name: 'Graphite', hex: '#2c2c2e' },
  { name: 'Gold', hex: '#c9a24a' },
  { name: 'Sage', hex: '#8fa58a' },
  { name: 'Rose', hex: '#e3a3b5' },
];

export const WOOD_FINISHES: Finish[] = [
  { name: 'Birch', hex: '#e6cfa6', wood: true },
  { name: 'Oak', hex: '#c9995f', wood: true },
  { name: 'Teak', hex: '#a8692f', wood: true },
  { name: 'Cherry', hex: '#9b4f2e', wood: true },
  { name: 'Rosewood', hex: '#6f2f22', wood: true },
  { name: 'Walnut', hex: '#5a3a24', wood: true },
  { name: 'Ebony', hex: '#2f2420', wood: true },
];

export const LED_PRESETS = [
  { name: 'Warm white', hex: '#ffd2a1' },
  { name: 'Cool white', hex: '#eef4ff' },
  { name: 'Pink', hex: '#ff7ac8' },
  { name: 'Red', hex: '#ff3b30' },
  { name: 'Amber', hex: '#ff9f0a' },
  { name: 'Green', hex: '#30d158' },
  { name: 'Ice blue', hex: '#64d2ff' },
  { name: 'Violet', hex: '#bf5af2' },
];

export function isWood(hex: string) {
  return WOOD_FINISHES.some((f) => f.hex === hex.toLowerCase());
}

let woodTex: THREE.CanvasTexture | null = null;

/** Procedural grain, light greys so the finish colour tints it. */
export function woodTexture(): THREE.CanvasTexture {
  if (woodTex) return woodTex;
  const W = 1024;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // long grain lines, gently wavy
  for (let i = 0; i < 140; i++) {
    const y0 = rnd() * H;
    const amp = 2 + rnd() * 6;
    const freq = 0.002 + rnd() * 0.006;
    const phase = rnd() * 10;
    const shade = 150 + Math.floor(rnd() * 80);
    g.strokeStyle = `rgba(${shade - 30},${shade - 45},${shade - 60},${0.08 + rnd() * 0.22})`;
    g.lineWidth = 0.6 + rnd() * 2.4;
    g.beginPath();
    for (let x = 0; x <= W; x += 8) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1) * amp * 0.3;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  // pores
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = `rgba(90,60,40,${rnd() * 0.12})`;
    g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1);
  }
  woodTex = new THREE.CanvasTexture(c);
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.anisotropy = 8;
  return woodTex;
}

/** Box-projected UVs (mm based) so the grain runs horizontally on every face. */
export function addBoxUVs(geom: THREE.BufferGeometry, mmPerRepeat = 160) {
  const pos = geom.getAttribute('position');
  const nor = geom.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u: number, v: number;
    if (az >= ax && az >= ay) { u = x; v = y; }
    else if (ax >= ay) { u = z + y * 0.15; v = y; }
    else { u = x; v = z; }
    uv[i * 2] = u / mmPerRepeat;
    uv[i * 2 + 1] = (v / mmPerRepeat) * 4;
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
