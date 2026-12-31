import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildPages } from './pages.mjs';
import { version } from '../skills/lint-everything/scripts/catalog.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, '_site');
await mkdir(join(out, 'engine'), { recursive: true });
for (const name of await readdir(join(root, 'web'))) {
  if (/^[a-z0-9-]+\.(?:css|mjs|svg|png)$/.test(name))
    await copyFile(join(root, 'web', name), join(out, name));
}
for (const name of ['archive', 'author', 'catalog', 'checks', 'config', 'data', 'demo', 'engine', 'facts', 'formats', 'markdown', 'office']) {
  const file = name + '.mjs';
  await copyFile(join(root, 'skills', 'lint-everything', 'scripts', file), join(out, 'engine', file));
}
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
await buildPages(out, pkg.homepage);
// Refuse to publish a partial module graph, including module workers.
const seen = new Set();
async function check(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const text = await readFile(file, 'utf8');
  const imports = /(?:from\s+|new URL\()['"](\.\/[^'"]+\.mjs)['"]/g;
  for (const m of text.matchAll(imports)) await check(join(dirname(file), m[1]));
}
await check(join(out, 'app.mjs'));
await writeFile(join(out, '.nojekyll'), '');
await import('./verify-site.mjs');
console.log('Built the local playground for Lint Everything ' + version + ' in _site/');
