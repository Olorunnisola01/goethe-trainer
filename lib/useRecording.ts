import { useCallback, useEffect, useRef } from 'react';

/* ──────────────────────────────────────────────────────────────────────────
   useRecording.ts — plays a recording of which we know when each line starts
   and ends (dialogues: lib/useDialogue.ts, stories: lib/storyVoice.ts).

   play() tells the page which line is being spoken and resolves with the first
   line that was not heard: one more than the last when all went well, less when
   the file could not be played (the device's voice can go on from there), -1
   when it was stopped.
   ────────────────────────────────────────────────────────────────────────── */

export type Spans = [start: number, end: number][];

const files = new Map<string, Promise<Record<string, Spans> | null>>();
/** The times of all recordings in a file; null when it cannot be loaded (then it is tried again next time) */
export function timesOf(file: string): Promise<Record<string, Spans> | null> {
  let p = files.get(file);
  if (!p) {
    p = fetch(file)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .catch(() => { files.delete(file); return null; });
    files.set(file, p);
  }
  return p;
}

interface Options {
  from?: number;
  to?: number;
  /** Asked again and again, so a change of the speed is heard at once */
  rate?: () => number;
  onLine: (i: number) => void;
}

export function useRecording() {
  const player = useRef<HTMLAudioElement | null>(null);   // only one: phones trust a player that was started by a tap
  const clock = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const end = useRef<((next: number) => void) | null>(null);

  const stop = useCallback(() => {
    player.current?.pause();
    end.current?.(-1);
  }, []);
  useEffect(() => stop, [stop]);

  const play = useCallback((src: string, spans: Spans, { from = 0, to = spans.length - 1, rate = () => 1, onLine }: Options) => {
    stop();
    return new Promise<number>(resolve => {
      const a = player.current ??= new Audio();
      let line = from;
      const finish = (next: number) => {
        if (end.current !== finish) return;
        end.current = null;
        clearInterval(clock.current);
        a.pause();
        resolve(next);
      };
      end.current = finish;
      const jump = () => {
        if (end.current !== finish) return;
        a.currentTime = Math.max(0, spans[from][0] - .05);
        a.muted = false;
      };
      a.onerror = () => finish(line);
      if (a.getAttribute('src') !== src) { a.src = src; a.muted = from > 0; }   // silent until it is at the right place
      a.playbackRate = a.defaultPlaybackRate = rate();
      if (a.readyState >= 1) jump(); else a.onloadedmetadata = jump;
      onLine(line);
      clock.current = setInterval(() => {
        if (a.playbackRate !== rate()) a.playbackRate = rate();
        while (line < to && a.currentTime >= spans[line + 1][0] - .1) onLine(line += 1);
        if (a.ended || a.currentTime >= spans[to][1] + .15) finish(to + 1);
      }, 50);
      a.play().catch(e => { if (e?.name !== 'AbortError') finish(line); });
    });
  }, [stop]);

  /** True when a recording was playing */
  const pause = useCallback(() => {
    if (!end.current || player.current?.paused) return false;
    player.current?.pause();
    return true;
  }, []);
  const resume = useCallback(() => { if (end.current) void player.current?.play().catch(() => end.current?.(-1)); }, []);

  return { play, stop, pause, resume };
}
