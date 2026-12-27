/* ──────────────────────────────────────────────────────────────────────────
   The learning path ("Lernpfad"): a level as one road of lessons.
   Everything here is plain logic; the pages are in app/(dashboard)/lernpfad.

   No level data in here, because every page of the app loads this file: the
   roadmaps come from roads.ts (pages built on the server) or useRoad.ts (browser).

   Progress is a map lesson id → best score in percent. -1 means the lesson was
   skipped by passing the chapter test. No entry: not done yet.
   ────────────────────────────────────────────────────────────────────────── */

import type { ChapterContent, ChapterInfo, LessonInfo, PathInfo } from './types';

export const PATH_LEVELS = ['A1', 'A2', 'B1', 'B2'];
export const PASS_MARK = 70;       // percent needed in a chapter test
export const SKIPPED = -1;

export type PathProgress = Record<string, number>;

/** "a2-03-w1" → "A2" */
export const levelOf = (lessonId: string) => lessonId.split('-')[0].toUpperCase();
export const nextLevel = (level: string): string | undefined => PATH_LEVELS[PATH_LEVELS.indexOf(level) + 1];
export const pathHref = (level: string) => `/lernpfad/${level}`;
export const lessonHref = (id: string) => `/lernpfad/lektion?id=${id}`;

export const isDone = (progress: PathProgress, id: string) => progress[id] !== undefined;

export interface LessonPlace { path: PathInfo; chapter: ChapterInfo; chapterNo: number; lesson: LessonInfo; next: LessonInfo | null }

/** A lesson with its surroundings, or null for an unknown id */
export function findLesson(path: PathInfo, id: string): LessonPlace | null {
  const all = path.chapters.flatMap(c => c.lessons);
  const i = all.findIndex(l => l.id === id);
  if (i < 0) return null;
  const chapterNo = path.chapters.findIndex(c => c.lessons.includes(all[i]));
  return { path, chapter: path.chapters[chapterNo], chapterNo: chapterNo + 1, lesson: all[i], next: all[i + 1] ?? null };
}

/** The first lesson that is not done: where the learner is now (null = level finished) */
export function currentLesson(path: PathInfo, progress: PathProgress): LessonInfo | null {
  for (const c of path.chapters) for (const l of c.lessons) if (!isDone(progress, l.id)) return l;
  return null;
}

/** Done lessons stay open, the next one is open, and so is the test of the current chapter */
export function isOpen(place: LessonPlace, progress: PathProgress): boolean {
  if (isDone(progress, place.lesson.id)) return true;
  const now = currentLesson(place.path, progress);
  return now?.id === place.lesson.id || (place.lesson.type === 'test' && !!now && place.chapter.lessons.includes(now));
}

/** A passed chapter test closes its chapter, also for a lesson the path got later: nobody is sent back to it */
export function settled(path: PathInfo, progress: PathProgress): PathProgress {
  const late = path.chapters.filter(c => isDone(progress, c.lessons[c.lessons.length - 1].id)).flatMap(c => c.lessons).filter(l => !isDone(progress, l.id));
  return late.length ? { ...progress, ...Object.fromEntries(late.map(l => [l.id, SKIPPED])) } : progress;
}

export const countDone = (lessons: LessonInfo[], progress: PathProgress) => lessons.filter(l => isDone(progress, l.id)).length;

export function pathPercent(path: PathInfo, progress: PathProgress): number {
  const all = path.chapters.flatMap(c => c.lessons);
  const done = countDone(all, progress);
  return done === all.length ? 100 : Math.min(99, Math.round((done / all.length) * 100));
}

/** Both copies together: what is done anywhere is done, and the better score counts */
export function mergePath(a: PathProgress | undefined, b: PathProgress | undefined): PathProgress {
  const out: PathProgress = { ...a };
  for (const [id, score] of Object.entries(b ?? {})) out[id] = Math.max(out[id] ?? SKIPPED, score);
  return out;
}

/* ── Progress on this device ──────────────────────────────────────────────
   The path goes on when the learner signs out, so the device keeps its own copy.
   It remembers whose it is: another account on the same device starts fresh. */
const DEVICE = 'dlpath_device';
interface DevicePath { uid: string; path: PathProgress }

function readDevice(): DevicePath | null {
  try {
    const d = JSON.parse(localStorage.getItem(DEVICE) || 'null') as DevicePath | null;
    return d && typeof d.uid === 'string' && d.path ? d : null;
  } catch { return null; }
}
/** Progress to continue with: signed out → the device's; signed in → own, plus what was done here signed out */
export function loadPath(uid: string, own: PathProgress | undefined): PathProgress {
  const d = readDevice();
  if (uid === 'guest') return d?.path ?? {};
  return mergePath(own, d && (d.uid === uid || d.uid === 'guest') ? d.path : undefined);
}
export function savePath(uid: string, path: PathProgress) {
  const owner = uid === 'guest' ? readDevice()?.uid ?? 'guest' : uid;
  try { localStorage.setItem(DEVICE, JSON.stringify({ uid: owner, path })); } catch { /* ignore */ }
}

/* ── The level the learner is working on: the home page opens with it ─────── */
const LEVEL = 'dlpath_level';
export function saveLevel(level: string) {
  try { localStorage.setItem(LEVEL, level); } catch { /* ignore */ }
}
/** The level used last on this device, else the highest one with a finished lesson */
export function startLevel(progress: PathProgress): string {
  let last: string | null = null;
  try { last = localStorage.getItem(LEVEL); } catch { /* ignore */ }
  if (last && PATH_LEVELS.includes(last)) return last;
  const begun = new Set(Object.keys(progress).map(levelOf));
  return [...PATH_LEVELS].reverse().find(l => begun.has(l)) ?? PATH_LEVELS[0];
}

/* ── Where a started lesson was left ─────────────────────────────────────── */
const STEP = 'dlpath_step';
export interface OpenStep { id: string; step: number; right: number; total: number }
export function readStep(id: string): OpenStep | null {
  try {
    const s = JSON.parse(localStorage.getItem(STEP) || 'null') as OpenStep | null;
    return s?.id === id && s.step > 0 ? s : null;
  } catch { return null; }
}
export function saveStep(s: OpenStep | null) {
  try { if (s) localStorage.setItem(STEP, JSON.stringify(s)); else localStorage.removeItem(STEP); } catch { /* ignore */ }
}

/* ── Lesson content, one file per chapter ─────────────────────────────────── */
const loaded = new Map<string, Promise<ChapterContent>>();
export function loadChapter(path: PathInfo, chapterId: string): Promise<ChapterContent> {
  const url = `/data/path/${chapterId}.json?v=${path.v}`;
  let p = loaded.get(url);
  if (!p) {
    p = fetch(url).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<ChapterContent>; });
    p.catch(() => loaded.delete(url));   // a failed load may be tried again
    loaded.set(url, p);
  }
  return p;
}
