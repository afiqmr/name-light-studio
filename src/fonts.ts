// Bundled OFL-1.1 Google Fonts (via @fontsource, latin subset, WOFF).
import montserrat from '@fontsource/montserrat/files/montserrat-latin-800-normal.woff?url';
import poppins from '@fontsource/poppins/files/poppins-latin-700-normal.woff?url';
import archivoBlack from '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff?url';
import bebas from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff?url';
import nunito from '@fontsource/nunito/files/nunito-latin-900-normal.woff?url';
import varela from '@fontsource/varela-round/files/varela-round-latin-400-normal.woff?url';
import fredoka from '@fontsource/fredoka/files/fredoka-latin-600-normal.woff?url';
import fredokaBold from '@fontsource/fredoka/files/fredoka-latin-700-normal.woff?url';
import zilla from '@fontsource/zilla-slab/files/zilla-slab-latin-700-normal.woff?url';
import arvo from '@fontsource/arvo/files/arvo-latin-700-normal.woff?url';
import pacifico from '@fontsource/pacifico/files/pacifico-latin-400-normal.woff?url';
import lobster from '@fontsource/lobster/files/lobster-latin-400-normal.woff?url';
import dancing from '@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff?url';
import kaushan from '@fontsource/kaushan-script/files/kaushan-script-latin-400-normal.woff?url';

export type FontCategory = 'Bold Sans' | 'Rounded' | 'Slab' | 'Script' | 'My Fonts';

export interface FontEntry {
  id: string;
  name: string;
  style: string;
  category: FontCategory;
  url?: string; // bundled
  buffer?: ArrayBuffer; // uploaded
  cssFamily: string;
}

const f = (id: string, name: string, style: string, category: FontCategory, url: string): FontEntry => ({
  id,
  name,
  style,
  category,
  url,
  cssFamily: `nls-${id}`,
});

export const BUNDLED_FONTS: FontEntry[] = [
  f('montserrat', 'Montserrat', 'ExtraBold', 'Bold Sans', montserrat),
  f('poppins', 'Poppins', 'Bold', 'Bold Sans', poppins),
  f('archivo-black', 'Archivo Black', 'Regular', 'Bold Sans', archivoBlack),
  f('bebas-neue', 'Bebas Neue', 'Regular', 'Bold Sans', bebas),
  f('nunito', 'Nunito', 'Black', 'Rounded', nunito),
  f('varela-round', 'Varela Round', 'Regular', 'Rounded', varela),
  f('fredoka', 'Fredoka', 'SemiBold', 'Rounded', fredoka),
  f('fredoka-bold', 'Fredoka', 'Bold', 'Rounded', fredokaBold),
  f('zilla-slab', 'Zilla Slab', 'Bold', 'Slab', zilla),
  f('arvo', 'Arvo', 'Bold', 'Slab', arvo),
  f('pacifico', 'Pacifico', 'Regular', 'Script', pacifico),
  f('lobster', 'Lobster', 'Regular', 'Script', lobster),
  f('dancing-script', 'Dancing Script', 'Bold', 'Script', dancing),
  f('kaushan-script', 'Kaushan Script', 'Regular', 'Script', kaushan),
];

export const CATEGORIES: FontCategory[] = ['Bold Sans', 'Rounded', 'Slab', 'Script', 'My Fonts'];

const registered = new Set<string>();

/** Register a CSS @font-face so the picker can preview the font. */
export async function registerCssFont(entry: FontEntry) {
  if (registered.has(entry.cssFamily)) return;
  registered.add(entry.cssFamily);
  try {
    const src = entry.buffer ? entry.buffer.slice(0) : `url(${entry.url})`;
    const face = new FontFace(entry.cssFamily, src as any);
    await face.load();
    document.fonts.add(face);
  } catch {
    /* preview only, ignore */
  }
}

export async function fetchFontBuffer(entry: FontEntry): Promise<ArrayBuffer> {
  if (entry.buffer) return entry.buffer.slice(0);
  const res = await fetch(entry.url!);
  if (!res.ok) throw new Error(`Font download failed (${res.status})`);
  return res.arrayBuffer();
}
