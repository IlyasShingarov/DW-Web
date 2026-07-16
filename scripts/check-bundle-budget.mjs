import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const files = [];

async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await collect(path);
    else if (/\.(html|css|js)$/.test(entry.name)) files.push(path);
  }
}

await collect('dist');
let compressedBytes = 0;
for (const path of files) {
  compressedBytes += gzipSync(await readFile(path)).byteLength;
}
const hardBudget = 600 * 1024;

if (compressedBytes > hardBudget) {
  throw new Error(
    `Initial static resources exceed 600 KiB: ${(compressedBytes / 1024).toFixed(1)} KiB`,
  );
}

console.log(`Initial static resources: ${(compressedBytes / 1024).toFixed(1)} KiB gzip (budget: 600 KiB)`);
