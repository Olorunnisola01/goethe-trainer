/* Turns the material of a lesson into quiz items. Runs in the browser, so the
   questions come in a new order (and with other wrong answers) every time. */

import type { ActivityType, WeakWord } from '@/lib/gamification';
import type { PathWord, PhraseSet, Question, Step, WordOrder } from './types';

export interface ChoiceItem {
  k: 'choice';
  q: string;
  task?: string;                 // what to do, instead of "Choose the right answer"
  sub?: string;
  img?: string;
  hear?: string;                 // German text to listen to (big button, plays by itself)
  hideText?: boolean;            // only heard, not shown
  o: string[];
  a: number;
  e?: string;
  after?: string;                // German text read aloud after answering
  act: ActivityType;
  word?: { de: string; en: string };
  part?: number;                 // which text or recording the question belongs to
}
export interface MatchItem { k: 'match'; pairs: { de: string; en: string }[] }
export interface OrderItem { k: 'order'; a: string[]; end?: string; e?: string }
export interface TypeItem { k: 'type'; q: string; img?: string; answers: string[]; word: { de: string; en: string } }
export type QuizItem = ChoiceItem | MatchItem | OrderItem | TypeItem;

interface Pair { w: string; t: string; img?: string; alt?: string[] }

export function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** The single meanings of a translation: "the bill; the invoice" → bill, invoice */
const meanings = (t: string) => t.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[,;/]/)
  .map(x => x.replace(/[^\p{L}\d' ]/gu, ' ').trim().replace(/^(to|the|a|an) /, '').trim()).filter(Boolean);
const sameMeaning = (a: string, b: string) => { const m = new Set(meanings(a)); return meanings(b).some(x => m.has(x)); };
const kind = (w: string) => (/^(der|die|das) /.test(w) ? 'noun' : /[.!?]$/.test(w) ? 'phrase' : 'other');

/** Three wrong answers that cannot also be right, of the same kind where possible */
function others(x: Pair, pool: Pair[]): Pair[] {
  const out: Pair[] = [];
  const free = shuffle(pool.filter(p => p.w !== x.w && !sameMeaning(p.t, x.t)));
  for (const p of [...free.filter(p => kind(p.w) === kind(x.w)), ...free]) {
    if (out.length === 3) break;
    if (!out.some(o => o.w === p.w || sameMeaning(o.t, p.t))) out.push(p);
  }
  return out;
}

type Mode = 'de-en' | 'en-de' | 'hear';
function choice(x: Pair, pool: Pair[], mode: Mode): ChoiceItem {
  const wrong = others(x, pool);
  const text = (p: Pair) => (mode === 'en-de' ? p.w : p.t);
  const o = shuffle([x, ...wrong]).map(text);
  const base = { k: 'choice' as const, o, a: o.indexOf(text(x)), act: 'quiz' as const, word: { de: x.w, en: x.t } };
  if (mode === 'en-de') return { ...base, q: x.t, img: x.img, after: x.w };
  if (mode === 'hear') return { ...base, q: x.w, hear: x.w, hideText: true };
  return { ...base, q: x.w, hear: x.w };
}

const MODES: Mode[] = ['de-en', 'en-de', 'hear'];
const choices = (list: Pair[], pool: Pair[]) => {
  const start = Math.floor(Math.random() * MODES.length);
  return shuffle(list).map((x, i) => choice(x, pool, MODES[(start + i) % MODES.length]));
};

function match(list: Pair[]): MatchItem[] {
  const pick: Pair[] = [];
  for (const p of shuffle(list)) if (pick.length < 5 && p.w.length < 40 && !pick.some(x => sameMeaning(x.t, p.t))) pick.push(p);
  return pick.length < 4 ? [] : [{ k: 'match', pairs: pick.map(p => ({ de: p.w, en: p.t })) }];
}

const asChoice = (q: Question, part?: number): ChoiceItem => {
  // Right / wrong questions keep their order, all others are mixed
  const o = q.o[0] === 'Richtig' ? q.o : shuffle(q.o);
  return { k: 'choice', q: q.q, task: q.k, sub: q.s, o, a: o.indexOf(q.o[q.a]), e: q.e, act: q.t === 'verb' ? 'verb' : 'grammar', part };
};
const asOrder = (s: WordOrder): OrderItem => ({ k: 'order', a: s.a, end: s.end, e: s.e });

/** Short single words can be asked in writing */
const canType = (p: Pair) => p.w.length <= 15 && !/[/().…,]/.test(p.w);
const typing = (x: Pair): TypeItem => ({ k: 'type', q: x.t, img: x.img, word: { de: x.w, en: x.t }, answers: [x.w, ...(x.alt ?? [])] });

export function wordQuiz(list: PathWord[], pool: PathWord[]): QuizItem[] {
  return [...match(list), ...choices(list, pool)];
}

export function phraseQuiz(set: PhraseSet): QuizItem[] {
  const list = set.phrases.map(p => ({ w: p.de, t: p.en }));
  return [...match(list), ...choices(shuffle(list).slice(0, 8), list)];
}

export function grammarQuiz(qs: Question[], ord: WordOrder[]): QuizItem[] {
  return [...shuffle(qs).map(q => asChoice(q)), ...shuffle(ord).map(asOrder)];
}

/** Questions about texts or recordings stay in the order of the text */
export function textQuiz(parts: Question[][], act: ActivityType): ChoiceItem[] {
  return parts.flatMap((qs, part) => qs.map(q => ({ ...asChoice(q, part), act })));
}

/** Revision and chapter test: a mix of words, grammar and word order */
export function reviewQuiz(step: Extract<Step, { k: 'review' }>, words: Record<string, PathWord>, weak: WeakWord[]): QuizItem[] {
  const pool = Object.values(words);
  const own = shuffle(step.w).slice(0, step.n).map(w => words[w]);
  const old = step.old.map(w => words[w]);
  const mine: Pair[] = step.test ? [] : weak
    .filter(w => ![...own, ...old].some(x => x.w === w.de)).slice(0, 3)
    .map(w => words[w.de] ?? { w: w.de, t: w.en });
  const all: Pair[] = [...own, ...old, ...mine];
  const typed = shuffle(all.filter(canType)).slice(0, 2);
  const rest = shuffle([
    ...choices(all.filter(x => !typed.includes(x)), pool),
    ...typed.map(typing),
    ...shuffle(step.qs).slice(0, step.nq).map(q => asChoice(q)),
    ...shuffle(step.ord).slice(0, step.no).map(asOrder),
  ]);
  return step.test ? rest : [...match(own), ...rest];
}

/* ── Checking a typed answer ──────────────────────────────────────────────── */
const norm = (s: string) => s.toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^\p{L}\d ]/gu, ' ').replace(/\s+/g, ' ').trim();
const noArticle = (s: string) => s.replace(/^(der|die|das) /, '');
/** Umlauts may be written ae, oe, ue; a missing article is fine, a wrong one is not */
export function typedRight(input: string, answers: string[]): boolean {
  const x = norm(input);
  return !!x && answers.some(a => norm(a) === x || norm(noArticle(a)) === x);
}
