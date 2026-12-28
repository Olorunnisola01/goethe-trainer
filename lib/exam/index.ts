import type { ActivityType } from '@/lib/gamification';
import type { Exam, Item, ReadPart } from './types';

/* The model exams of the Goethe-Zertifikat B1: which there are, how they are
   scored, and what is kept on the device. */

export const MODULES = ['reading', 'listening', 'writing', 'speaking'] as const;
export type Module = (typeof MODULES)[number];
export const isModule = (s: string | null): s is Module => MODULES.includes(s as Module);

export const MODULE_INFO: Record<Module, { icon: string; de: string; min: number; act: ActivityType }> = {
  reading:   { icon: '📖', de: 'Lesen',     min: 65, act: 'read' },
  listening: { icon: '🎧', de: 'Hören',     min: 40, act: 'listen' },
  writing:   { icon: '✍️', de: 'Schreiben', min: 60, act: 'write' },
  speaking:  { icon: '🎙', de: 'Sprechen',  min: 15, act: 'speak' },
};

export interface ExamEntry {
  id: string;
  no: number;
  topics: string;
  v: number;             // raise when the file changes: the service worker keeps data files
  recorded?: boolean;    // recordings in /audio/exam/<id>/; without them the device reads
}
export const EXAMS: ExamEntry[] = [
  { id: 'b1-1', no: 1, v: 1, recorded: true, topics: 'Austauschjahr, Taschengeld, Jobs für Jugendliche, Ganztagsschule, Videospiele, Schönheit' },
  { id: 'b1-2', no: 2, v: 1, recorded: true, topics: 'Reisen mit den Eltern, Einkaufszentrum, Auto fahren mit 16, Tierheim, Sport als Beruf, Urlaub im Ausland' },
  { id: 'b1-3', no: 3, v: 1, recorded: true, topics: 'Stadt und Dorf, getrennter Unterricht, Reparieren, Essen ohne Fleisch, Großeltern, Schuluniform' },
];

export const loadExam = (x: ExamEntry): Promise<Exam> =>
  fetch(`/data/exams/${x.id}.json?v=${x.v}`).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
export const recordingUrl = (x: ExamEntry, id: string) => `/audio/exam/${x.id}/${id}.mp3?v=${x.v}`;

/* ── Scoring ────────────────────────────────────────────────────────────── */

export const PASS = 60;
/** 30 tasks → 100 points, as in the official table (times 3.33, rounded) */
export const pointsOf = (right: number) => Math.round((right * 100) / 30);
export const itemsOf = (p: ReadPart): Item[] => ('texts' in p ? p.texts.flatMap(t => t.items) : p.items);

/** One line of the official score sheet, with the points for the best mark */
export interface Criterion { id: string; key: string; de: string; max: number; gate?: boolean }
/** Share of the points for each of the marks A to E */
export const MARKS = [1, .75, .5, .25, 0];

const row = (task: number, de: string, key: string, max: number, gate = false): Criterion => ({ id: `r${task}-${key}`, key, de, max, gate });
export const WRITING_ROWS: Criterion[][] = [1, 2, 3].map(n => [
  row(n, 'Erfüllung', 'fulfil', n < 3 ? 10 : 4, true),
  row(n, 'Kohärenz', 'cohere', n < 3 ? 10 : 4),
  row(n, 'Wortschatz', 'words', n < 3 ? 10 : 6),
  row(n, 'Strukturen', 'grammar', n < 3 ? 10 : 6),
]);
export const SPEAKING_ROWS: Criterion[][] = [
  [row(1, 'Erfüllung', 'fulfil', 8, true), row(1, 'Interaktion', 'interact', 4), row(1, 'Wortschatz', 'words', 8), row(1, 'Strukturen', 'grammar', 8)],
  [row(2, 'Erfüllung', 'fulfil', 12), row(2, 'Kohärenz', 'cohere', 4), row(2, 'Wortschatz', 'words', 12), row(2, 'Strukturen', 'grammar', 12)],
  [row(3, 'Erfüllung', 'fulfil', 16), row(3, 'Aussprache', 'sound', 16)],
];

/** Points of one task from the learner's own marks; undefined until all lines have one */
export function ratePoints(rows: Criterion[], answers: Answers): number | undefined {
  if (rows.some(r => typeof answers[r.id] !== 'number')) return undefined;
  if (rows.some(r => r.gate && answers[r.id] === 4)) return 0;     // task missed: no points at all
  return rows.reduce((n, r) => n + r.max * MARKS[answers[r.id] as number], 0);
}

export const wordCount = (s: string) => s.trim().split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length;

/* ── What is kept on the device ─────────────────────────────────────────── */

export type Answers = Record<string, number | boolean | string>;
export interface Run {
  left: number;          // seconds on the clock
  answers: Answers;
  heard?: string[];      // recordings that have been played to the end
  done?: boolean;
}
export interface ModuleState { run?: Run; best?: number; last?: number }
type Store = Record<string, ModuleState>;

const storeKey = (uid?: string) => `dlexam_${uid ?? 'guest'}`;
export function readStore(uid?: string): Store {
  try { return JSON.parse(localStorage.getItem(storeKey(uid)) ?? '{}') as Store; } catch { return {}; }
}
export function saveModule(uid: string | undefined, exam: string, mod: Module, change: ModuleState) {
  const all = readStore(uid);
  const id = `${exam}/${mod}`;
  try { localStorage.setItem(storeKey(uid), JSON.stringify({ ...all, [id]: { ...all[id], ...change } })); } catch { /* storage full or blocked */ }
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const examHref = (id: string, mod: Module) => `/ueben/pruefung?exam=${id}&modul=${mod}`;
export const EXAM_HOME = '/ueben/pruefung';
