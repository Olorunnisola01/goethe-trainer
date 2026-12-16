/**
 * Word counts per level, generated from public/data/vocab.json by scripts/vocab-counts.mjs
 * (runs automatically before `npm run dev` and `npm run build`).
 * The JSON holds only four numbers, so it is safe to import from client components.
 */
import counts from './vocabCounts.json';

export type VocabLevel = 'A1' | 'A2' | 'B1' | 'B2';

export const VOCAB_COUNTS: Record<VocabLevel, number> = counts;

export const VOCAB_TOTAL = Object.values(VOCAB_COUNTS).reduce((sum, n) => sum + n, 0);
