/* ──────────────────────────────────────────────────────────────────────────
   cardVoice.ts — recorded German for the vocabulary cards.

   Every German word and example sentence on the cards (A1 to B2) has a
   recording in /audio/de. A file is named after the text it says: the
   FNV-1a hash of what toSpeech() makes of it, so a text finds its recording
   without a lookup table. AUDIO_INDEX_URL lists the hashes that exist, so
   anything else goes straight to the voice of the device.

   After changing recordings or card texts: node scripts/build-audio-index.mjs
   and raise the version in lib/dataUrls.ts.
   ────────────────────────────────────────────────────────────────────────── */

import { AUDIO_INDEX_URL, AUDIO_VERSION } from './dataUrls';

/** The recordings are spoken calmly. The usual speed setting plays them exactly
    as they were recorded; other settings are faster or slower from there. */
const RECORDED_AT = 0.85;

/** Name of the recording of a text (after toSpeech) */
export function clipHash(text: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
}

const urlOf = (hash: number) => {
  const name = hash.toString(16).padStart(8, '0');
  return `/audio/de/${name.slice(0, 2)}/${name}.mp3?v=${AUDIO_VERSION}`;
};

/* ── Which recordings exist ───────────────────────────────────────────────── */

let known: Set<number> | null = null;
let loading: Promise<void> | null = null;

/** Loads the list of recordings (about 50 KB, once per visit) */
export function loadClips(): Promise<void> {
  if (known || typeof window === 'undefined') return Promise.resolve();
  loading ??= fetch(AUDIO_INDEX_URL)
    .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((d: { hashes: string }) => {
      const bytes = Uint8Array.from(atob(d.hashes), c => c.charCodeAt(0));
      known = new Set(new Uint32Array(bytes.buffer));
    })
    .catch(() => { loading = null; });   // try again next time
  return loading;
}
if (typeof window !== 'undefined') setTimeout(loadClips, 0);

/** The recording of a text: its address, null if there is none, undefined while the list is still loading */
export function clipUrl(text: string): string | null | undefined {
  if (!known) return undefined;
  const h = clipHash(text);
  return known.has(h) ? urlOf(h) : null;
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

export function playClip(url: string, rate: number, on: ClipEvents): Clip {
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

  const speed = Math.min(2, Math.max(0.5, rate / RECORDED_AT));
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
