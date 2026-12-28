/**
 * Checks that every story has its two recordings and that their times fit the
 * sentences the page shows (npm run is not needed: node scripts/check-stories.mjs).
 */
import fs from 'node:fs';
import { storySentences } from '../lib/storySentences.ts';

const stories = JSON.parse(fs.readFileSync('public/data/stories.json', 'utf8'));
const times = {}, bad = [];
let seconds = 0, bytes = 0;
for (const level of new Set(stories.map(s => s.level))) Object.assign(times, JSON.parse(fs.readFileSync(`public/data/audio-stories/${level.toLowerCase()}.json`, 'utf8')));
for (const s of stories) for (const lang of ['de', 'en']) {
  const key = `${s.id}-${lang}`, t = times[key], file = `public/audio/stories/${key}.mp3`;
  if (!t || !fs.existsSync(file)) { bad.push(`${key}: no recording`); continue; }
  const lines = 1 + storySentences(s[lang]).length;
  if (t.length !== lines) bad.push(`${key}: ${t.length} times for ${lines} lines`);
  if (t.some(([a, b], i) => !(b > a) || (i && a < t[i - 1][1] - .05))) bad.push(`${key}: times out of order`);
  seconds += t.at(-1)[1]; bytes += fs.statSync(file).size;
}
console.log(bad.length ? bad.join('\n') : 'All stories fit their recordings.');
console.log(`${stories.length} stories, ${(seconds / 3600).toFixed(1)} hours, ${Math.round(bytes / 1e6)} MB`);
process.exitCode = bad.length ? 1 : 0;
