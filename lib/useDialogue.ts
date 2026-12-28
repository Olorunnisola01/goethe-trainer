import { useEffect, useRef, useState } from 'react';
import { speakAwait, stopAll } from './cloudVoice';
import { DEFAULT_RATES, getRate } from './speechRates';
import { storyVoice } from './storyVoice';
import { timesOf, useRecording } from './useRecording';

/* ──────────────────────────────────────────────────────────────────────────
   useDialogue.ts — plays the practice dialogues of convo.json (and, in the
   learning path, the stories).

   Every dialogue has one recording, /audio/convo/<level>/<id>.mp3, in which
   each person has a voice of their own. audio-convo.json says where every line
   starts and ends in it, so the line being spoken can be marked and a single
   line can be played alone. The recordings are calm; the learner's speed for
   German sentences makes them faster or slower from there. Without a recording
   (offline, or a dialogue that is new) the voices of the device read the lines.

   After changing a dialogue or its recording, raise VERSION.
   ────────────────────────────────────────────────────────────────────────── */

const VERSION = 1;

export interface Talk {
  key?: string;                                   // "A1-CONV001"; a story "A1_001", then line 0 is its title
  lines: { de: string; side?: 'left' | 'right'; v?: 'f' | 'm' }[];
}

const voiceOf = (key: string) => key.includes('_') ? storyVoice(key, 'de') : {
  id: key,
  times: `/data/audio-convo.json?v=${VERSION}`,
  src: `/audio/convo/${key.replace('-', '/')}.mp3?v=${VERSION}`,
};

export function useDialogue(first?: string) {
  const [at, setAt] = useState(-1);               // the line being spoken, -1 when silent
  const run = useRef(0);
  const recording = useRecording();
  const { stop: silence } = recording;

  const quiet = () => {
    run.current += 1;
    silence();
    stopAll();
  };
  const stop = () => { quiet(); setAt(-1); };
  const file = voiceOf(first ?? 'A1-CONV001').times;
  useEffect(() => { void timesOf(file); return () => { run.current += 1; stopAll(); }; }, [file]);

  const play = async (d: Talk, from = 0, to = d.lines.length - 1) => {
    quiet();
    const mine = run.current;
    setAt(from);
    const voice = d.key ? voiceOf(d.key) : null;
    const spans = voice && (await timesOf(voice.times))?.[voice.id];
    if (run.current !== mine) return;
    let next = from;
    if (voice && spans?.length === d.lines.length) {
      next = await recording.play(voice.src, spans, { from, to, rate: () => getRate('deSentence') / DEFAULT_RATES.deSentence, onLine: setAt });
    }
    for (let i = next; i <= to && run.current === mine; i++) {
      setAt(i);
      const { de, side, v } = d.lines[i];
      await speakAwait(de, { lang: 'de', voice: (v ?? (side === 'right' ? 'm' : 'f')) === 'm' ? 'male' : 'female', rate: getRate('deSentence'), clips: false });
    }
    if (run.current === mine) setAt(-1);
  };
  /** One line only */
  const say = (d: Talk, i: number) => play(d, i, i);

  return { at, play, say, stop };
}
