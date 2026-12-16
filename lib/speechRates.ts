/* ──────────────────────────────────────────────────────────────────────────
   speechRates.ts — the learner's reading speeds for vocabulary audio.

   Four separate speeds: German word, English word, German sentence,
   English sentence. Saved in localStorage and shared by every page that
   reads vocabulary aloud, so a change applies everywhere at once (also
   to a read-aloud that is already running, from the next item on).
   ────────────────────────────────────────────────────────────────────────── */

import { useSyncExternalStore } from 'react';

export type RateKey = 'deWord' | 'enWord' | 'deSentence' | 'enSentence';
export type Rates = Record<RateKey, number>;

export const DEFAULT_RATES: Rates = { deWord: 0.85, enWord: 0.9, deSentence: 0.85, enSentence: 0.9 };
export const RATE_MIN = 0.5;
export const RATE_MAX = 1.5;
export const RATE_STEP = 0.05;

const KEY = 'speechRates.v1';
const listeners = new Set<() => void>();
let cache: Rates | null = null;

const clamp = (n: number) => Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(n * 100) / 100));

function read(): Rates {
  if (cache) return cache;
  let saved: Partial<Rates> = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* ignore */ }
  const r = { ...DEFAULT_RATES };
  (Object.keys(r) as RateKey[]).forEach(k => {
    if (typeof saved[k] === 'number' && isFinite(saved[k] as number)) r[k] = clamp(saved[k] as number);
  });
  cache = r;
  return r;
}

function write(r: Rates) {
  cache = r;
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* ignore */ }
  listeners.forEach(l => l());
}

/** Current speed for one part (read at the moment of speaking). */
export function getRate(k: RateKey): number {
  if (typeof window === 'undefined') return DEFAULT_RATES[k];
  return read()[k];
}

export function setRate(k: RateKey, v: number) {
  write({ ...read(), [k]: clamp(v) });
}

export function resetRates() {
  write({ ...DEFAULT_RATES });
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { cache = null; l(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(l); window.removeEventListener('storage', onStorage); };
}

/** React hook: the four speeds, kept in sync across components and tabs. */
export function useSpeechRates(): Rates {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_RATES);
}
