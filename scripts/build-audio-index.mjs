/* Lists the recordings in public/audio/de for the app (public/data/audio-de.json)
   and reports card texts without a recording.
   Run after changing recordings or card texts: node scripts/build-audio-index.mjs */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { toSpeech } from '../lib/speechText.ts';

const root = new URL('../public/', import.meta.url);
const hashOf = text => {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
};

const have = new Set();
for (const dir of readdirSync(new URL('audio/de/', root))) {
  for (const f of readdirSync(new URL(`audio/de/${dir}/`, root))) {
    if (!/^[0-9a-f]{8}\.mp3$/.test(f) || f.slice(0, 2) !== dir) throw new Error(`Unexpected file audio/de/${dir}/${f}`);
    have.add(parseInt(f, 16));
  }
}
const sorted = Uint32Array.from([...have].sort((a, b) => a - b));
writeFileSync(new URL('data/audio-de.json', root), JSON.stringify({ hashes: Buffer.from(sorted.buffer).toString('base64') }));

const wanted = new Map();
for (const g of JSON.parse(readFileSync(new URL('data/vocab.json', root), 'utf8')))
  for (const e of g.entries) for (const t of [e.w, e.ex ?? e.de]) if (t) wanted.set(hashOf(toSpeech(t, 'de')), `${g.level}: ${t}`);
const missing = [...wanted].filter(([h]) => !have.has(h)).map(([, t]) => t);
const unused = [...have].filter(h => !wanted.has(h));
console.log(`${have.size} recordings, ${wanted.size} card texts, ${missing.length} without a recording, ${unused.length} recordings no card uses`);
missing.slice(0, 40).forEach(t => console.log('  no recording:', t));
unused.slice(0, 40).forEach(h => console.log('  not used:', h.toString(16).padStart(8, '0')));
