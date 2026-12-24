/* ──────────────────────────────────────────────────────────────────────────
   cloudVoice.ts — everything the app says aloud, behind one handle-based API.

   German words and sentences of the vocabulary cards have a recording
   (cardVoice.ts). All other text, English, and anything that cannot be loaded
   is spoken by the device: Web Speech API (germanVoice.ts) or Android's TTS.

     speak(text, { lang, voice, rate, onStart, onEnd, onError }) → handle
     speakDE(text, rate?, opts?)      → German (best on-device voice)
     speakEN(text, rate?, opts?)      → English (best on-device voice)
     speakDEMale(text, rate?, opts?)  → German, distinct "male" voice for
                                         Konversation dialogue when available
     speakAwait(text, opts?)          → Promise that resolves on end/error
     stopAll()                        → stop whatever is currently playing
     pauseSpeaking() / resumeSpeaking()
   ────────────────────────────────────────────────────────────────────────── */

import { applyGermanVoice, applyEnglishVoice, getGermanVoicePair } from './germanVoice';
import { isNative, nativeSpeak, nativeStop } from './nativeTts';
import { toSpeech } from './speechText';
import { clipUrl, loadClips, playClip, type Clip } from './cardVoice';

export {
  warmUpVoices,
  warmUpEnglishVoice,
  waitForGermanVoice,
  getGermanVoicePair,
  getGermanVoice,
  getEnglishVoice,
} from './germanVoice';

export type SpeakLang = 'de' | 'en';
export type SpeakVoiceGender = 'female' | 'male';

export interface SpeakOptions {
  lang?: SpeakLang;
  voice?: SpeakVoiceGender;
  rate?: number;
  /** false: always the device voice, for texts read in one go (dialogues, stories), so the voice stays the same */
  clips?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err?: unknown) => void;
}

export interface SpeakHandle {
  stop(): void;
  pause(): void;
  resume(): void;
}

/* ── Global "now playing" tracking ───────────────────────────────────────── */

let _activeHandle: SpeakHandle | null = null;

/** Stop whatever is currently playing. */
export function stopAll(): void {
  if (_activeHandle) {
    _activeHandle.stop();
    return;
  }
  if (isNative()) {
    nativeStop();
    return;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

/** Pause the currently playing utterance. */
export function pauseSpeaking(): void {
  _activeHandle?.pause();
}

/** Resume previously paused playback. */
export function resumeSpeaking(): void {
  _activeHandle?.resume();
}

/* ── Core speak() ─────────────────────────────────────────────────────────── */

const INDEX_WAIT = 1200;   // ms to wait for the list of recordings when something is spoken right after loading

/**
 * Speak `text`: the recording if the vocabulary cards have one, otherwise the
 * best available on-device voice. Cancels any currently-playing speech first.
 */
export function speak(text: string, opts: SpeakOptions = {}): SpeakHandle {
  const lang: SpeakLang = opts.lang ?? 'de';
  const voiceGender: SpeakVoiceGender = opts.voice ?? 'female';
  const rate = opts.rate ?? (lang === 'de' ? 0.9 : 0.92);
  text = toSpeech(text, lang);  // study notation (der/die, z. B., Pl.) → clear spoken form

  stopAll();

  let stopped = false;
  let settled = false;
  let clip: Clip | null = null;      // set while a recording is playing
  let paused = false;
  let wake: (() => void) | null = null;   // what to do on resume, if paused before anything played

  const settle = () => {
    if (settled) return;
    settled = true;
    if (_activeHandle === handle) _activeHandle = null;
    opts.onEnd?.();
  };

  const handle: SpeakHandle = {
    stop() {
      stopped = true;
      if (clip) {
        clip.stop();
      } else if (isNative()) {
        nativeStop();
      } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      }
      settle();
    },
    pause() {
      paused = true;
      if (clip) { clip.pause(); return; }
      if (isNative()) return;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.pause(); } catch { /* ignore */ }
      }
    },
    resume() {
      paused = false;
      if (wake) { const go = wake; wake = null; go(); return; }
      if (clip) { clip.resume(); return; }
      if (isNative()) return;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.resume(); } catch { /* ignore */ }
      }
    },
  };

  _activeHandle = handle;

  const byDevice = () => {
    clip = null;
    if (stopped) return;
    speakOnDevice(text, lang, voiceGender, rate, {
      onStart: () => opts.onStart?.(),
      onEnd: () => { if (!stopped) settle(); },
      onError: () => { if (!stopped) { opts.onError?.(); settle(); } },
    });
  };
  const byRecording = (url: string) => {
    clip = playClip(url, rate, { onStart: () => opts.onStart?.(), onEnd: settle, onFail: byDevice });
  };

  if (lang !== 'de' || voiceGender === 'male' || opts.clips === false) {
    byDevice();
    return handle;
  }
  const url = clipUrl(text);
  if (url !== undefined) {
    if (url) byRecording(url); else byDevice();
    return handle;
  }
  // The list of recordings is still loading (first seconds of a visit)
  Promise.race([loadClips(), new Promise(done => setTimeout(done, INDEX_WAIT))]).then(() => {
    const go = () => {
      if (stopped) return;
      const late = clipUrl(text);
      if (late) byRecording(late); else byDevice();
    };
    if (paused) wake = go; else go();
  });
  return handle;
}

interface DeviceEvents { onStart: () => void; onEnd: () => void; onError: () => void }

/** The voice of the device: Android's own in the app, Web Speech in the browser */
function speakOnDevice(text: string, lang: SpeakLang, voiceGender: SpeakVoiceGender, rate: number, on: DeviceEvents): void {
  if (isNative()) {
    on.onStart();
    nativeSpeak(text, lang, rate).then(on.onEnd).catch(on.onError);
    return;
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    on.onError();
    return;
  }

  const utt = new SpeechSynthesisUtterance(text);
  if (lang === 'de') {
    applyGermanVoice(utt, rate);
    if (voiceGender === 'male') {
      const { male } = getGermanVoicePair();
      if (male) utt.voice = male;
      else utt.pitch = 0.82; // pitch-shift the female voice for a distinct dialogue speaker
    }
  } else {
    applyEnglishVoice(utt, rate);
  }
  utt.onstart = on.onStart;
  utt.onend = on.onEnd;
  utt.onerror = on.onError;
  window.speechSynthesis.speak(utt);
}

/** German voice. Mirrors the old `speakDE(text, rate)` signature. */
export function speakDE(text: string, rate = 0.9, opts: Omit<SpeakOptions, 'lang' | 'voice' | 'rate'> = {}): SpeakHandle {
  return speak(text, { ...opts, lang: 'de', voice: 'female', rate });
}

/** English voice. Mirrors the old `speakEN(text, rate)` signature. */
export function speakEN(text: string, rate = 0.92, opts: Omit<SpeakOptions, 'lang' | 'voice' | 'rate'> = {}): SpeakHandle {
  return speak(text, { ...opts, lang: 'en', voice: 'female', rate });
}

/** German voice, second speaker — used for the other side of Konversation dialogues. */
export function speakDEMale(text: string, rate = 0.9, opts: Omit<SpeakOptions, 'lang' | 'voice' | 'rate'> = {}): SpeakHandle {
  return speak(text, { ...opts, lang: 'de', voice: 'male', rate });
}

/**
 * Speak `text` and resolve once playback ends (or errors / a generous safety
 * timeout elapses). For sequential/playlist-style playback that previously
 * awaited `utt.onend`.
 */
export function speakAwait(text: string, opts: SpeakOptions = {}): Promise<void> {
  return new Promise(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    speak(text, {
      ...opts,
      onEnd: () => { opts.onEnd?.(); finish(); },
      onError: (e) => { opts.onError?.(e); finish(); },
    });
    // Safety net: never block forever even if no event fires.
    const safetyMs = Math.max(8000, text.length * 180);
    setTimeout(finish, safetyMs);
  });
}
