// Make the tsc test output runnable in Node: add .js to relative imports and
// point opentype.js at its ESM build.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../.test-build/', import.meta.url);
for (const f of readdirSync(dir)) {
  if (!f.endsWith('.js')) continue;
  const url = new URL(f, dir);
  const src = readFileSync(url, 'utf8')
    .replace(/from '(\.\/[\w-]+)'/g, "from '$1.js'")
    .replace("from 'opentype.js'", "from 'opentype.js/dist/opentype.mjs'");
  writeFileSync(url, src);
}
