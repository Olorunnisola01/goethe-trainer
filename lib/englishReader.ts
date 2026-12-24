/* ──────────────────────────────────────────────────────────────────────────
   englishReader.ts — who reads the English of the vocabulary cards.

   George has recorded every card. Nathaniel has recorded A1, A2 and the first
   part of B1; where he has no recording, George reads. The choice is saved in
   localStorage and applies to every page that reads vocabulary aloud, from
   the next word on.
   ────────────────────────────────────────────────────────────────────────── */

import { useSyncExternalStore } from 'react';

export type EnglishReader = 'george' | 'nathaniel';
export const DEFAULT_READER: EnglishReader = 'george';

export const READERS: { id: EnglishReader; name: string; note: string }[] = [
  { id: 'george',    name: 'George',    note: 'All levels' },
  { id: 'nathaniel', name: 'Nathaniel', note: 'A1, A2, part of B1' },
];

const KEY = 'englishReader.v1';
const listeners = new Set<() => void>();
let cache: EnglishReader | null = null;

function read(): EnglishReader {
  if (cache) return cache;
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* ignore */ }
  return cache = READERS.find(r => r.id === saved)?.id ?? DEFAULT_READER;
}

/** The chosen voice (read at the moment of speaking) */
export function getEnglishReader(): EnglishReader {
  return typeof window === 'undefined' ? DEFAULT_READER : read();
}

export function setEnglishReader(r: EnglishReader) {
  cache = r;
  try { localStorage.setItem(KEY, r); } catch { /* ignore */ }
  listeners.forEach(l => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { cache = null; l(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(l); window.removeEventListener('storage', onStorage); };
}

/** React hook: the chosen voice, kept in sync across components and tabs */
export function useEnglishReader(): EnglishReader {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_READER);
}
