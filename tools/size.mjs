// Fails when the build is over the budgets in section 11 of prd.md.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });

const loaded = files('dist').filter((f) => /\.(html|js|css|woff2|svg|png|webmanifest)$/.test(f));
const sizeOf = (f) => (/\.(woff2|png)$/.test(f) ? statSync(f).size : gzipSync(readFileSync(f)).length);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const js = loaded.filter((f) => f.endsWith('.js')).reduce((sum, f) => sum + sizeOf(f), 0);
const all = loaded.reduce((sum, f) => sum + sizeOf(f), 0);

console.log(`JavaScript ${kb(js)} of 120 KB, first load ${kb(all)} of 300 KB`);
if (js > 120 * 1024 || all > 300 * 1024) {
  console.error('Over the size budget.');
  process.exit(1);
}
