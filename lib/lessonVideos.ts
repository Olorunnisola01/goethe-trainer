/* The lesson videos: one per grammar section, found by the number at the start
   of its title ("3.2 Possessive Pronouns …" → "3.2"). lessonVideos.json holds
   the length, the chapters and the second at which each German sentence of the
   section is spoken. The files are in public/video/lessons. */

import data from './lessonVideos.json';

/** What the player needs to know about a film. */
export interface FilmInfo {
  no: string;
  title: string;
  /** File name without its ending; also the poster's name. */
  file: string;
  /** Length in seconds. */
  sec: number;
  /** Chapters: name and start in seconds. */
  steps: [string, number][];
}

export interface LessonVideo extends FilmInfo {
  /** German text (see `plainText`) → the second at which it is spoken. */
  at: Record<string, number>;
}

const VIDEOS = data as unknown as Record<string, LessonVideo>;
const VERSION = 4;   // raise it when a video file is replaced: browsers keep the old one for a year

export function lessonVideoOf(title: string): LessonVideo | undefined {
  return VIDEOS[/^\d+\.\d+/.exec(title)?.[0] ?? ''];
}
export const videoSrc = (v: FilmInfo) => `/video/lessons/${v.file}.mp4?v=${VERSION}`;
export const posterSrc = (v: FilmInfo) => `/video/lessons/${v.file}.webp?v=${VERSION}`;

/** Letters only, so that bold marks, brackets and punctuation don't matter. */
export function plainText(s: string): string {
  return s.replace(/\([^)]*\)/g, ' ').toLowerCase().replace(/[^a-zäöüß0-9]+/g, ' ').trim();
}
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/* ─── What this learner has watched (kept on the device) ─── */
export interface Watched { t: number; done?: boolean }
const KEY = 'gt_lesson_videos';

export function readWatched(): Record<string, Watched> {
  if (typeof window === 'undefined') return {};
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}
export function saveWatched(no: string, w: Watched) {
  try {
    const all = readWatched();
    all[no] = { t: Math.round(w.t), done: w.done || all[no]?.done };
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* storage blocked: the video still plays */ }
}
