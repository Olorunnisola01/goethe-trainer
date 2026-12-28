import { useEffect, useRef, useState } from 'react';
import { speakAwait, stopAll } from '@/lib/cloudVoice';
import { recordingUrl, type ExamEntry } from '.';
import type { Recording } from './types';

/* Plays the recordings of an exam the way the real one does: time to read the
   questions, then the text once or twice. Texts without a recording are read by
   the voices of the device. */

export type Playing =
  | { id: string; phase: 'prep'; left: number }
  | { id: string; phase: 'play'; n: number; who?: string }
  | { id: string; phase: 'gap' };

const GAP = 4;                  // seconds between the first and the second time
const RATE = .95;

/** Sentences: some browsers fall silent in the middle of a long text */
const sentences = (t: string) => t.match(/[^.!?]+[.!?]+[“”]?\s*|[^.!?]+$/g) ?? [t];

export function useTrack(entry: ExamEntry) {
  const [now, setNow] = useState<Playing | null>(null);
  const [mute, setMute] = useState(false);     // the device has no voice that works
  const run = useRef(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const skip = useRef<(() => void) | null>(null);

  const quiet = () => {
    run.current += 1;
    skip.current?.();
    audio.current?.pause();
    audio.current = null;
    stopAll();
  };
  const stop = () => { quiet(); setNow(null); };
  useEffect(() => quiet, []);

  const wait = (ms: number) => new Promise<void>(done => {
    const id = setTimeout(done, ms);
    skip.current = () => { clearTimeout(id); done(); };
  });

  const file = (rec: Recording) => new Promise<boolean>(done => {
    const a = new Audio(recordingUrl(entry, rec.id));
    audio.current = a;
    a.onended = () => done(true);
    a.onpause = () => { if (audio.current !== a) done(true); };   // stopped from outside
    a.onerror = () => done(false);
    a.play().catch(() => done(false));
  });

  /** Resolves with true when everything has been heard to the end */
  const play = async (rec: Recording, { prep = 0, plays = 1 } = {}): Promise<boolean> => {
    quiet();
    const mine = run.current;
    const gone = () => run.current !== mine;
    let spoken = false;
    setMute(false);
    let skipped = false;
    for (let left = prep; left > 0 && !skipped; left--) {
      setNow({ id: rec.id, phase: 'prep', left });
      const from = Date.now();
      await wait(1000);
      if (gone()) return false;
      skipped = Date.now() - from < 900;
    }
    for (let n = 1; n <= plays; n++) {
      setNow({ id: rec.id, phase: 'play', n });
      const played = entry.recorded && await file(rec);
      if (gone()) return false;
      if (!played) {
        for (const line of rec.lines) {
          setNow({ id: rec.id, phase: 'play', n, who: line.who });
          for (const s of sentences(line.t)) {
            await speakAwait(s, { lang: 'de', voice: line.v === 'm' ? 'male' : 'female', rate: RATE, clips: false, onStart: () => { spoken = true; } });
            if (gone()) return false;
          }
        }
        // Nothing was heard, so it must not count as one of the times
        if (!spoken) { setMute(true); setNow(null); return false; }
      }
      if (n < plays) {
        setNow({ id: rec.id, phase: 'gap' });
        await wait(GAP * 1000);
        if (gone()) return false;
      }
    }
    setNow(null);
    return true;
  };

  return { now, mute, play, stop, skip: () => skip.current?.() };
}
export type Track = ReturnType<typeof useTrack>;
