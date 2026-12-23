// Writes lib/vocabCounts.json (number of vocabulary entries per level) from public/data/vocab.json,
// and lib/dataCounts.json (verbs, verb-quiz questions, word-order exercises, writing tasks) from the other data files.
// Runs automatically before `npm run dev` and `npm run build`, so the counts shown on the site
// always match the data. Run it by hand with: node scripts/vocab-counts.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const vocab = JSON.parse(readFileSync(new URL('../public/data/vocab.json', import.meta.url), 'utf8'));
const counts = { A1: 0, A2: 0, B1: 0, B2: 0 };
for (const topic of vocab) {
  if (topic.level in counts) counts[topic.level] += topic.entries.length;
}
writeFileSync(new URL('../lib/vocabCounts.json', import.meta.url), JSON.stringify(counts, null, 2) + '\n');
console.log('vocab counts:', counts);

const load = (file) => JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), 'utf8'));
const dataCounts = {
  verbs: load('verbs.json').length,
  verbQuiz: load('verbquiz.json').length,
  wordOrder: load('sentence_order.json').length,
  writing: load('write.json').length,
};
writeFileSync(new URL('../lib/dataCounts.json', import.meta.url), JSON.stringify(dataCounts, null, 2) + '\n');
console.log('data counts:', dataCounts);
