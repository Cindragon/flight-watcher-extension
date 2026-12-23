// Bundles the extension into dist/, or dist-e2e/ (--e2e), which talks to the
// fake API of e2e/run.mjs instead of the real one.
import { build } from 'esbuild';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';

const e2e = process.argv.includes('--e2e');
const outdir = e2e ? 'dist-e2e' : 'dist';
const api = e2e ? 'http://127.0.0.1:43117/api/v1' : 'https://www.searchapi.io/api/v1';

await rm(outdir, { recursive: true, force: true });
await cp('static', outdir, { recursive: true });
if (e2e) {
  const file = `${outdir}/manifest.json`;
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  await writeFile(file, JSON.stringify(manifest, null, 2));
}
await build({
  entryPoints: ['src/background.ts', 'src/popup.ts', 'src/options.ts'],
  bundle: true,
  format: 'esm',
  target: 'chrome120',
  charset: 'utf8',
  outdir,
  define: { __API_BASE__: JSON.stringify(api) },
});
console.log(`Built ${outdir}/`);
