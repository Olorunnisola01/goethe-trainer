/* Shapes of the learning path ("Lernpfad"). The data is written by
   scripts/build-path.mjs; change both together. */

import type { GrammarSection } from '@/components/grammar/GrammarBody';

export interface TwoLang { en: string; de: string }

export type LessonType =
  | 'words' | 'grammar' | 'verbs' | 'phrases' | 'reading'
  | 'listening' | 'speaking' | 'exam' | 'review' | 'test';

/* ── The roadmap: lib/path/<level>.json ───────────────────────────────────── */
export interface LessonInfo {
  id: string;            // "a1-03-w2": level, chapter, lesson
  type: LessonType;
  title: TwoLang;
  min: number;           // about how many minutes it takes, with its videos
  videos?: number;       // lesson videos in it (grammar)
  steps: number;
  img?: string;
  sub?: string;
}
export interface ChapterInfo { id: string; icon: string; title: TwoLang; lessons: LessonInfo[] }
export interface PathInfo {
  level: string;
  title: TwoLang;
  v: string;             // changes with the content: cache key of the chapter files
  counts: { words: number; grammar: number; dialogues: number; stories: number; lessons: number };
  chapters: ChapterInfo[];
}

/* ── The lessons of one chapter: public/data/path/<chapter>.json ──────────── */
export interface PathWord { w: string; t: string; de: string; en: string; img?: string; alt?: string[] /* words with the same meaning */ }
export interface Question {
  q: string; o: string[]; a: number;
  e?: string;                      // explanation
  k?: string;                      // what to do, shown as the header
  s?: string;                      // small line above the question
  t?: 'grammar' | 'verb';
}
export interface WordOrder { a: string[]; end?: string; e?: string }
export type Voice = 'f' | 'm';
export interface Line { who: string; side: 'left' | 'right'; v: Voice; de: string; en: string }
export interface Dialogue { key: string /* its recording, see lib/useDialogue.ts */; title: string; about: string; lines: Line[] }
export interface Story { key: string /* its recording, see lib/storyVoice.ts */; title: string; titleEn: string; de: string[][]; en: string[]; vocab: { de: string; en: string }[] }
export interface PhraseSet { en: string; de: string; phrases: { de: string; en: string }[] }
export interface VerbCardData { verb: string; meaning: string; irregular: boolean; present: Record<string, string>; perfekt: string; praet?: string /* from B1 on */ }
export interface Turn { who?: string; v: Voice; de: string }
export interface WritingTask { title: string; type: string; scenario: string; template: string; answers: string[]; bank: string[]; tip?: string }
export interface SpeakingTask { title: string; instructions: string; instructionsEn: string; examplePrompt: string; duration: number }

export type Step =
  | { k: 'words'; w: string[] }
  | { k: 'wquiz'; w: string[] }
  | { k: 'dialog'; d: Dialogue }
  | { k: 'role'; d: Dialogue }
  | { k: 'story'; s: Story; listen?: boolean }
  | { k: 'grammar'; sections: GrammarSection[] }
  | { k: 'quiz'; qs: Question[]; ord: WordOrder[] }
  | { k: 'phrases'; set: PhraseSet }
  | { k: 'pquiz'; set: PhraseSet }
  | { k: 'verbs'; verbs: VerbCardData[] }
  | { k: 'read'; title: string; text: string; qs: Question[] }
  | { k: 'listen'; title: string; items: { turns: Turn[]; qs: Question[] }[]; plays?: number }
  | { k: 'write'; x: WritingTask; again?: boolean }
  | { k: 'speak'; x: SpeakingTask }
  | { k: 'review'; test?: boolean; w: string[]; n: number; old: string[]; qs: Question[]; nq: number; ord: WordOrder[]; no: number };

export interface ChapterContent {
  id: string;
  words: Record<string, PathWord>;
  lessons: Record<string, Step[]>;
}
