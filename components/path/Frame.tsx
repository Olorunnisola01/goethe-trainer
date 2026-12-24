'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { speakAwait, stopAll } from '@/lib/cloudVoice';
import { getRate } from '@/lib/speechRates';
import { useT } from '@/context/LanguageContext';

/* The parts every step of a lesson shares: a scrolling body, a bottom bar with
   the next button, and reading German aloud. */

/** Sound on or off for everything that would play by itself */
export const AutoSound = createContext(true);

export function Frame({ children, foot, wide }: { children: ReactNode; foot: ReactNode; wide?: boolean }) {
  return (
    <>
      <div className="lp-body"><div className={`lp-col${wide ? ' wide' : ''}`}>{children}</div></div>
      <div className="lp-foot">{foot}</div>
    </>
  );
}

/** Bottom bar: the big button that always leads on, with an optional way back */
export function Next({ onNext, label, onBack, disabled }: { onNext: () => void; label?: string; onBack?: () => void; disabled?: boolean }) {
  const { t } = useT();
  useEnter(onNext, !disabled);
  return (
    <div className="lp-foot-row">
      {onBack && <button type="button" className="lp-btn ghost" onClick={onBack} aria-label={t('path.back')}>←</button>}
      <button type="button" className="lp-btn" onClick={onNext} disabled={disabled}>{label ?? t('path.next')}</button>
    </div>
  );
}

/** Enter presses the next button, unless the focus is on another button or a text field */
export function useEnter(run: () => void, active = true) {
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat) return;
      if (e.target instanceof HTMLElement && e.target.closest('button, a, input, textarea, select')) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}

export interface Spoken { de: string; v?: 'f' | 'm' }

/** Reads lines one after the other; `at` is the line being read, -1 when silent */
export function useReader() {
  const run = useRef(0);
  const [at, setAt] = useState(-1);

  const stop = () => { run.current += 1; stopAll(); setAt(-1); };
  // Recordings only for a single text: a dialogue, a story or a verb table keeps one voice throughout
  const play = async (lines: Spoken[], from = 0, clips = lines.length === 1) => {
    stopAll();
    const mine = (run.current += 1);
    for (let i = from; i < lines.length; i++) {
      setAt(i);
      const kind = lines[i].de.includes(' ') ? 'deSentence' : 'deWord';
      await speakAwait(lines[i].de, { lang: 'de', voice: lines[i].v === 'm' ? 'male' : 'female', rate: getRate(kind), clips });
      if (run.current !== mine) return;
    }
    setAt(-1);
  };
  /** One line only; it keeps its place for the highlight */
  const say = (lines: Spoken[], i: number) => play(lines.slice(0, i + 1), i, lines.length === 1);

  useEffect(() => () => { run.current += 1; stopAll(); }, []);
  return { at, play, say, stop };
}

/** Plays something once when it appears, unless sound is off */
export function useAutoPlay(start: () => void) {
  const on = useContext(AutoSound);
  const latest = useRef(start);
  useEffect(() => { latest.current = start; });
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(() => latest.current(), 250);   // after the card has appeared
    return () => clearTimeout(id);
    // Only when it appears: switching the sound back on does not start it again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function PlayButton({ playing, onPlay, onStop, label }: { playing: boolean; onPlay: () => void; onStop: () => void; label: string }) {
  const { t } = useT();
  return (
    <button type="button" className={`lp-play${playing ? ' on' : ''}`} onClick={playing ? onStop : onPlay}>
      <span aria-hidden="true">{playing ? '⏹' : '▶'}</span> {playing ? t('path.stop') : label}
    </button>
  );
}
