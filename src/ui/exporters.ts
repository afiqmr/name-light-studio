import JSZip from 'jszip';
import { meshToStl } from '../geometry/stl';
import type { DesignParams, PartMesh } from '../geometry/types';

export function slug(text: string) {
  return (
    text
      .replace(/\n/g, '-')
      .normalize('NFKD')
      .replace(/[^\w-]+/g, '')
      .replace(/-+/g, '-')
      .slice(0, 40) || 'sign'
  );
}

export function partFileName(text: string, part: PartMesh, index: number) {
  const ch = /[A-Za-z0-9]/.test(part.char) ? part.char : `u${part.char.codePointAt(0)!.toString(16)}`;
  const kind = /[a-z]/.test(part.char) ? 'lower' : /[A-Z]/.test(part.char) ? 'upper' : 'char';
  return `${slug(text)}_${String(index + 1).padStart(2, '0')}_${ch}-${kind}_${part.kind}.stl`;
}

// Inside a claude.ai artifact, page-started downloads are blocked, so files go
// through the platform's "downloads" capability. Locally, a normal link is used.
type Downloads = { save: (r: { filename: string; data: Blob }) => Promise<unknown> } | null;
const host = (window as any).claude as { use?: (n: string) => Promise<any> } | undefined;
const downloadsReady: Promise<Downloads> = host?.use
  ? host.use('downloads').catch(() => null)
  : Promise.resolve(null);

async function download(blob: Blob, name: string) {
  if (host?.use) {
    const timeout = new Promise<Downloads>((r) => setTimeout(() => r(null), 8000));
    const d = await Promise.race([downloadsReady, timeout]);
    if (d) {
      try {
        await d.save({ filename: name, data: blob });
      } catch (e: any) {
        if (e?.code === 'declined') return;
        throw new Error(`Save failed (${e?.code ?? 'unknown'}). ${e?.message ?? ''}`.trim());
      }
      return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadPartStl(text: string, part: PartMesh, index: number) {
  const buf = meshToStl(part.positions, part.indices, part.label);
  return download(new Blob([buf], { type: 'model/stl' }), partFileName(text, part, index));
}

export async function downloadZip(text: string, parts: PartMesh[], params: DesignParams, fontName: string, printerName: string) {
  const zip = new JSZip();
  parts.forEach((p, i) => zip.file(partFileName(text, p, i), meshToStl(p.positions, p.indices, p.label)));
  const info = [
    `Name Light Studio export`,
    `Name: ${text.replace(/\n/g, ' / ')}`,
    `Font: ${fontName}`,
    `Printer: ${printerName}`,
    `Date: ${new Date().toISOString()}`,
    ``,
    `Units: millimetres. Parts lie flat, back side down (z = 0).`,
    ``,
    `Parameters:`,
    ...Object.entries(params).map(([k, v]) => `  ${k}: ${v}`),
    ``,
    `Parts:`,
    ...parts.map((p, i) => `  ${partFileName(text, p, i)}  ${p.size.map((v) => v.toFixed(1)).join(' x ')} mm  watertight=${p.manifold}`),
  ].join('\n');
  zip.file('README.txt', info);
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  await download(blob, `${slug(text)}_parts.zip`);
}
