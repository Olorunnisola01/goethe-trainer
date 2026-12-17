/* Runs after `next build` (npm "postbuild").

   Next 16's static export writes the per-segment prefetch files of a route in
   nested folders, for example
     out/notizen/__next.!KGRhc2hib2FyZCk/notizen/__PAGE__.txt
   but the client router asks for them as one flat, dot-joined name:
     out/notizen/__next.!KGRhc2hib2FyZCk.notizen.__PAGE__.txt
   On a static host those requests 404 (navigation still works through the
   route's full .txt payload, but every prefetch fails). Copy each nested file
   to the flat name the client requests. */

import { promises as fs } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('out');

async function* walk(dir) {
  for (const d of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) yield* walk(p);
    else yield p;
  }
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function main() {
  if (!(await exists(OUT))) {
    console.log('flatten-segment-prefetch: no out/ folder, skipped');
    return;
  }
  let copied = 0;
  for await (const file of walk(OUT)) {
    if (!file.endsWith('.txt')) continue;
    const parts = path.relative(OUT, file).split(path.sep);
    // First folder (not the file itself) whose name starts with "__next."
    const i = parts.findIndex((p, k) => k < parts.length - 1 && p.startsWith('__next.'));
    if (i < 0) continue;
    const flat = path.join(OUT, ...parts.slice(0, i), parts.slice(i).join('.'));
    if (await exists(flat)) continue;
    await fs.copyFile(file, flat);
    copied++;
  }
  console.log(`flatten-segment-prefetch: wrote ${copied} flat prefetch files`);
}

main().catch(err => { console.error(err); process.exit(1); });
