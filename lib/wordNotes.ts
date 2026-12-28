/* ──────────────────────────────────────────────────────────────────────────
   wordNotes.ts: short explanations of the vocabulary words, shown folded
   under an answered question of the vocab quiz.

   Compound words are taken apart (parts, word for word, everyday use), other
   words get a short tip for using or remembering them. Every B1 and B2 word
   has a note; simple A1 and A2 words have none.

   File per level: { "<German word>": { p, l, n } }. Two cards with the same
   word but another meaning use "<German word>|<English meaning>" as key.
   ────────────────────────────────────────────────────────────────────────── */
import { NOTES_URL } from './dataUrls';

export interface WordNote {
  /** Parts of the word in order: [German, English] */
  p?: [string, string][];
  /** The parts read word for word in English */
  l?: string;
  /** How the word is used, or how to remember it; **German words** in bold */
  n: string;
}
export type WordNotes = Record<string, WordNote>;

const files = new Map<string, Promise<WordNotes>>();

/** The notes of a level; empty when the level has none or the file cannot be loaded */
export function loadWordNotes(level: string): Promise<WordNotes> {
  const url = NOTES_URL[level as keyof typeof NOTES_URL];
  if (!url) return Promise.resolve({});
  let file = files.get(level);
  if (!file) {
    file = fetch(url).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<WordNotes>; })
      .catch(() => { files.delete(level); return {}; });   // offline: try again next time
    files.set(level, file);
  }
  return file;
}

export const noteOf = (notes: WordNotes | undefined, word: string, meaning: string): WordNote | undefined =>
  notes?.[`${word}|${meaning}`] ?? notes?.[word];

/** "das Amt → das Einwohnermeldeamt": shown when the last part carries the article of the whole word */
export function articleFrom(word: string, note: WordNote): { article: string; last: string } | null {
  const article = /^(der|die|das) /.exec(word)?.[1];
  const last = note.p?.at(-1)?.[0];
  if (!article || !last?.startsWith(`${article} `)) return null;
  // "die Digitalisierung der Arbeit": the last noun belongs to the addition, so it does not decide
  const head = word.replace(/ (?:der|des|von|im|in|mit|für|auf|gegen|als|und) .*/, '');
  if (head !== word && !head.toLowerCase().includes(last.slice(4, 8).toLowerCase())) return null;
  return { article, last };
}
