/* Lists the recordings in public/audio/de, en and en-nathaniel for the app
   (public/data/audio-<set>.json) and reports card texts without a recording.
   German and George's English (en) cover all four levels; Nathaniel covers A1,
   A2 and part of B1, and George reads where he has no recording.
   Run after changing recordings or card texts: node scripts/build-audio-index.mjs */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { toSpeech } from '../lib/speechText.ts';

const root = new URL('../public/', import.meta.url);
const hashOf = text => {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
};

const groups = JSON.parse(readFileSync(new URL('data/vocab.json', root), 'utf8'));
const textsOf = { de: e => [e.w, e.ex ?? e.de], en: e => [e.t, e.en] };

for (const set of ['de', 'en', 'en-nathaniel']) {
  const lang = set.slice(0, 2);
  const have = new Set();
  for (const dir of readdirSync(new URL(`audio/${set}/`, root))) {
    for (const f of readdirSync(new URL(`audio/${set}/${dir}/`, root))) {
      if (!/^[0-9a-f]{8}\.mp3$/.test(f) || f.slice(0, 2) !== dir) throw new Error(`Unexpected file audio/${set}/${dir}/${f}`);
      have.add(parseInt(f, 16));
    }
  }
  const sorted = Uint32Array.from([...have].sort((a, b) => a - b));
  writeFileSync(new URL(`data/audio-${set}.json`, root), JSON.stringify({ hashes: Buffer.from(sorted.buffer).toString('base64') }));

  const wanted = new Map();   // hash → level and text; the first card that uses a text counts
  for (const g of groups) for (const e of g.entries) for (const t of textsOf[lang](e)) {
    const h = t && hashOf(toSpeech(t, lang));
    if (t && !wanted.has(h)) wanted.set(h, `${g.level}: ${t}`);
  }
  const missing = [...wanted].filter(([h]) => !have.has(h)).map(([, t]) => t);
  const unused = [...have].filter(h => !wanted.has(h));
  const perLevel = ['A1', 'A2', 'B1', 'B2'].map(l => `${l} ${missing.filter(t => t.startsWith(l)).length}`).join(', ');
  console.log(`${set}: ${have.size} recordings, ${wanted.size} card texts, ${missing.length} without a recording (${perLevel}), ${unused.length} recordings no card uses`);
  if (set !== 'en-nathaniel') missing.slice(0, 40).forEach(t => console.log('  no recording:', t));
  unused.slice(0, 40).forEach(h => console.log('  not used:', h.toString(16).padStart(8, '0')));
}
