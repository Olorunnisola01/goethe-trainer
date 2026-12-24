/* ──────────────────────────────────────────────────────────────────────────
   soundscapePlayer.ts — background sounds for the vocabulary player.

   One sound at a time, looped without a gap, with its own volume. It runs on
   Web Audio, apart from the voices (cardVoice.ts uses an <audio> element):
     • phones: iPhones ignore the volume of an <audio> element, a gain node
       works everywhere;
     • loops: an <audio> element leaves a short gap at every repeat.
   A sound is loaded only when it is picked, and it only ever starts from a tap
   (picking it, or starting to read aloud with a sound picked earlier).
   The choice and the volume are saved on the device.
   ────────────────────────────────────────────────────────────────────────── */

import { useEffect, useSyncExternalStore } from 'react';
import { SOUNDSCAPES, LOOP_FROM, soundscapeUrl, type Soundscape } from './soundscapes';

/** ready: a sound is chosen but not playing (it starts with the next reading aloud) */
export type SoundscapeStatus = 'off' | 'ready' | 'loading' | 'playing' | 'failed';
export interface SoundscapeState {
  id: string | null;
  volume: number;            // 0 to 100, the position of the slider
  status: SoundscapeStatus;
}

const KEY = 'soundscape.v1';
const DEFAULTS: SoundscapeState = { id: null, volume: 50, status: 'off' };
const FADE_IN = 1.2;         // seconds
const FADE_OUT = 0.6;
const LEAVE_AFTER = 800;     // ms; changing from one vocabulary page to another keeps the sound

/* ── State ────────────────────────────────────────────────────────────────── */

const listeners = new Set<() => void>();
let state: SoundscapeState | null = null;

function read(): SoundscapeState {
  if (state) return state;
  let saved: Partial<SoundscapeState> = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* ignore */ }
  const id = SOUNDSCAPES.some(s => s.id === saved.id) ? saved.id! : null;
  const volume = typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 100 ? saved.volume : DEFAULTS.volume;
  return state = { id, volume, status: id ? 'ready' : 'off' };
}

function update(change: Partial<SoundscapeState>) {
  const next = state = { ...read(), ...change };
  try { localStorage.setItem(KEY, JSON.stringify({ id: next.id, volume: next.volume })); } catch { /* ignore */ }
  listeners.forEach(l => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function useSoundscape(): SoundscapeState {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}

/* ── Sound ────────────────────────────────────────────────────────────────── */

interface Loop { source: AudioBufferSourceNode; gain: GainNode }

let ctx: AudioContext | null = null;
let master: GainNode | null = null;       // the volume slider
let playing: Loop | null = null;
let decoded: { id: string; data: AudioBuffer } | null = null;   // only the latest one: 30 to 50 MB in memory
let request = 0;                          // id of the latest choice; older ones give up
let download: AbortController | null = null;
let sleepTimer: ReturnType<typeof setTimeout> | undefined;
let leaveTimer: ReturnType<typeof setTimeout> | undefined;

/** Slider position → loudness. Squared, because that sounds even to the ear. */
const gainOf = (volume: number) => (volume / 100) ** 2;

/** iPhones: play even when the ringer is switched off, like the recorded voices do */
function setAudioSession(type: 'playback' | 'auto') {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) try { session.type = type; } catch { /* not supported */ }
}

/** The audio context, running. Must be called from a tap the first time. */
function wakeContext(): AudioContext {
  clearTimeout(sleepTimer);
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = gainOf(read().volume);
    master.connect(ctx.destination);
    // A phone call or a locked screen stops the context: go on when the page is back
    const wake = () => {
      if (playing && ctx && ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => { /* the next tap tries again */ });
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pointerup', wake);
  }
  setAudioSession('playback');
  if (ctx.state !== 'running') ctx.resume().catch(() => { /* see wake */ });
  return ctx;
}

function fadeOut(loop: Loop, c: AudioContext) {
  const now = c.currentTime;
  loop.gain.gain.cancelScheduledValues(now);
  loop.gain.gain.setValueAtTime(loop.gain.gain.value, now);
  loop.gain.gain.linearRampToValueAtTime(0, now + FADE_OUT);
  loop.source.stop(now + FADE_OUT + 0.05);
}

async function load(track: Soundscape, c: AudioContext, signal: AbortSignal): Promise<AudioBuffer> {
  if (decoded?.id === track.id) return decoded.data;
  const res = await fetch(soundscapeUrl(track), { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return c.decodeAudioData(await res.arrayBuffer());
}

/** Loads the sound and fades over to it; the one before plays on until then */
async function start(track: Soundscape) {
  const mine = (request += 1);
  download?.abort();
  const abort = download = new AbortController();
  update({ id: track.id, status: 'loading' });
  try {
    const c = wakeContext();
    const data = await load(track, c, abort.signal);
    if (mine !== request) return;
    decoded = { id: track.id, data };

    const source = c.createBufferSource();
    source.buffer = data;
    // Joins up exactly, whatever silence the decoder adds at the front (see LOOP_FROM)
    source.loop = true;
    source.loopStart = LOOP_FROM;
    source.loopEnd = LOOP_FROM + track.seconds;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, c.currentTime);
    gain.gain.linearRampToValueAtTime(1, c.currentTime + FADE_IN);
    source.connect(gain).connect(master!);
    source.start(0, LOOP_FROM);

    if (playing) fadeOut(playing, c);
    playing = { source, gain };
    update({ status: 'playing' });
  } catch {
    if (mine !== request) return;
    silence();
    update({ status: 'failed' });
  }
}

/** Fades out whatever plays or is loading */
function silence() {
  request += 1;
  download?.abort();
  download = null;
  if (!ctx) return;
  if (playing) fadeOut(playing, ctx);
  playing = null;
  clearTimeout(sleepTimer);
  sleepTimer = setTimeout(() => { ctx?.suspend().catch(() => { /* ignore */ }); setAudioSession('auto'); }, FADE_OUT * 1000 + 200);
}

/* ── What the page uses ───────────────────────────────────────────────────── */

/** Picks a sound and plays it. Call it from a tap. */
export function pickSoundscape(track: Soundscape) {
  const { id, status } = read();
  if (id === track.id && (status === 'playing' || status === 'loading')) return;
  void start(track);
}

export function soundscapeOff() {
  silence();
  update({ id: null, status: 'off' });
}

/** Works at once, also while the sound plays */
export function setSoundscapeVolume(volume: number) {
  const v = Math.min(100, Math.max(0, Math.round(volume)));
  update({ volume: v });
  if (ctx && master) master.gain.setTargetAtTime(gainOf(v), ctx.currentTime, 0.04);
}

/** Reading aloud starts: play the sound that was picked earlier. Call it from a tap. */
export function soundscapeWithReading() {
  const { id, status } = read();
  const track = SOUNDSCAPES.find(s => s.id === id);
  if (track && (status === 'ready' || status === 'failed')) void start(track);
}

/** For the vocabulary page: the sound stops when the learner goes to another part of the app */
export function useSoundscapePage() {
  useEffect(() => {
    clearTimeout(leaveTimer);
    return () => {
      leaveTimer = setTimeout(() => {
        if (!read().id) return;
        silence();
        update({ status: 'ready' });
      }, LEAVE_AFTER);
    };
  }, []);
}
