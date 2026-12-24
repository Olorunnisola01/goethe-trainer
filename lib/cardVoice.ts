/* ──────────────────────────────────────────────────────────────────────────
   cardVoice.ts — recorded voices for the vocabulary cards.

   Every word and example sentence on the cards (A1 to B2) has a German
   recording in /audio/de and an English one in /audio/en (George). A second
   English voice, Nathaniel, is in /audio/en-nathaniel for part of the cards;
   it is used when the learner chose it (englishReader.ts). A file is named
   after the text it says: the FNV-1a hash of what toSpeech() makes of it, so
   a text finds its recording without a lookup table. AUDIO_INDEX_URL lists the hashes that exist per set,
   so anything else goes straight to the voice of the device.

   After changing recordings or card texts: node scripts/build-audio-index.mjs
   and raise the version in lib/dataUrls.ts.
   ────────────────────────────────────────────────────────────────────────── */

import { AUDIO_INDEX_URL, AUDIO_VERSION, type AudioSet } from './dataUrls';
import { getEnglishReader } from './englishReader';
import type { SpeechLang } from './speechText';

/** The recordings are spoken calmly. The usual speed setting (DEFAULT_RATES in
    speechRates.ts) plays them exactly as they were recorded; other settings are
    faster or slower from there. */
const RECORDED_AT: Record<SpeechLang, number> = { de: 0.85, en: 0.9 };

/** Name of the recording of a text (after toSpeech) */
export function clipHash(text: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
}

const urlOf = (hash: number, set: AudioSet) => {
  const name = hash.toString(16).padStart(8, '0');
  return `/audio/${set}/${name.slice(0, 2)}/${name}.mp3?v=${AUDIO_VERSION[set]}`;
};

/** Where to look for a recording, the chosen voice first */
const setsOf = (lang: SpeechLang): AudioSet[] =>
  lang === 'en' && getEnglishReader() === 'nathaniel' ? ['en-nathaniel', 'en'] : [lang];

/* ── Which recordings exist ───────────────────────────────────────────────── */

const known: Partial<Record<AudioSet, Set<number>>> = {};
const loading: Partial<Record<AudioSet, Promise<void>>> = {};

/** Loads the lists of recordings a language needs (at most 70 KB each, once per visit) */
export function loadClips(lang: SpeechLang): Promise<void> {
  return Promise.all(setsOf(lang).map(loadSet)).then(() => undefined);
}

export function loadSet(set: AudioSet): Promise<void> {
  if (known[set] || typeof window === 'undefined') return Promise.resolve();
  return loading[set] ??= fetch(AUDIO_INDEX_URL[set])
    .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((d: { hashes: string }) => {
      const bytes = Uint8Array.from(atob(d.hashes), c => c.charCodeAt(0));
      known[set] = new Set(new Uint32Array(bytes.buffer));
    })
    .catch(() => { delete loading[set]; });   // try again next time
}
if (typeof window !== 'undefined') setTimeout(() => { loadClips('de'); loadClips('en'); }, 0);

/** The recording of a text: its address, null if there is none, undefined while a list is still loading
    (loadedOnly: do without a list that is not there yet) */
export function clipUrl(text: string, lang: SpeechLang, loadedOnly = false): string | null | undefined {
  const h = clipHash(text);
  for (const set of setsOf(lang)) {
    const list = known[set];
    if (!list && !loadedOnly) return undefined;
    if (list?.has(h)) return urlOf(h, set);
  }
  return null;
}

/* ── Playing ──────────────────────────────────────────────────────────────── */

export interface ClipEvents {
  onStart: () => void;
  onEnd: () => void;
  /** The recording could not be played: use the voice of the device instead */
  onFail: () => void;
}
export interface Clip { stop(): void; pause(): void; resume(): void }

/* One player for everything: phones allow sound without a tap only on a player
   that has already been started by one. */
let player: HTMLAudioElement | null = null;
let current = 0;
const START_WITHIN = 4000;   // ms; on a very slow connection the device voice steps in

const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let unlockArmed = false;

/** The browser wants a tap first: the next one starts the player silently, so later recordings can play */
function unlockOnNextTap() {
  if (unlockArmed) return;
  unlockArmed = true;
  const events = ['pointerup', 'keydown'] as const;
  const unlock = () => {
    events.forEach(e => window.removeEventListener(e, unlock, true));
    unlockArmed = false;
    if (!player || !player.paused) return;
    current += 1;
    player.src = SILENCE;
    player.play().catch(() => { /* the next blocked recording asks again */ });
  };
  events.forEach(e => window.addEventListener(e, unlock, true));
}

export function playClip(url: string, lang: SpeechLang, rate: number, on: ClipEvents): Clip {
  const mine = (current += 1);
  const a = (player ??= new Audio());
  const live = () => mine === current;
  let started = false;
  let over = false;

  const finish = (how: () => void) => {
    if (over || !live()) return;
    over = true;
    clearTimeout(timer);
    how();
  };
  const fail = () => finish(() => { a.pause(); on.onFail(); });
  const timer = setTimeout(() => { if (!started) fail(); }, START_WITHIN);

  a.onplaying = () => { if (live() && !started) { started = true; clearTimeout(timer); on.onStart(); } };
  a.onended = () => finish(on.onEnd);
  a.onerror = fail;

  const speed = Math.min(2, Math.max(0.5, rate / RECORDED_AT[lang]));
  a.src = url;
  a.preservesPitch = true;
  a.defaultPlaybackRate = speed;
  a.playbackRate = speed;
  a.play().catch((e: unknown) => {
    if (over || !live()) return;
    if (e instanceof DOMException && e.name === 'NotAllowedError') unlockOnNextTap();
    fail();
  });

  return {
    stop() { over = true; clearTimeout(timer); if (live()) a.pause(); },
    pause() { if (live() && !over) { clearTimeout(timer); a.pause(); } },
    resume() { if (live() && !over) a.play().catch(fail); },
  };
}
