'use client';

/* Speed and voice panel for vocabulary audio: one slider each for the German
   word, English word, German sentence and English sentence, and the choice of
   the English voice. Settings are saved and shared by every page that reads
   vocabulary aloud. */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { speak } from '@/lib/cloudVoice';
import { loadSet } from '@/lib/cardVoice';
import { READERS, setEnglishReader, useEnglishReader, type EnglishReader } from '@/lib/englishReader';
import {
  useSpeechRates, setRate, resetRates, DEFAULT_RATES,
  RATE_MIN, RATE_MAX, RATE_STEP, type RateKey,
} from '@/lib/speechRates';

const ROWS: { key: RateKey; flag: string; label: string; lang: 'de' | 'en'; sample: string }[] = [
  { key: 'deWord',     flag: '🇩🇪', label: 'German word',      lang: 'de', sample: 'das Wörterbuch' },
  { key: 'enWord',     flag: '🇬🇧', label: 'English word',     lang: 'en', sample: 'the dictionary' },
  { key: 'deSentence', flag: '🇩🇪', label: 'German sentence',  lang: 'de', sample: 'Ich lerne jeden Tag Deutsch.' },
  { key: 'enSentence', flag: '🇬🇧', label: 'English sentence', lang: 'en', sample: 'I learn German every day.' },
];

function speedName(r: number): string {
  if (r < 0.7) return 'very slow';
  if (r < 0.85) return 'slow';
  if (r <= 1.0) return 'normal';
  if (r <= 1.2) return 'fast';
  return 'very fast';
}

const PANEL_W = 330;

export function SpeedControl() {
  const rates = useSpeechRates();
  const reader = useEnglishReader();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, w: PANEL_W });   // offset and width that keep the panel on screen
  const boxRef = useRef<HTMLDivElement>(null);

  // Place the panel under the button, nudged left/right so it never leaves the screen.
  useLayoutEffect(() => {
    if (!open || !boxRef.current) return;
    const place = () => {
      const r = boxRef.current!.getBoundingClientRect();
      // the visible width: on phones innerWidth can be wider than the screen
      const vw = Math.min(window.innerWidth, document.documentElement.clientWidth || Infinity,
        window.visualViewport?.width ?? Infinity);
      const w = Math.min(PANEL_W, vw - 16);
      let x = 0;
      if (r.left + w > vw - 8) x = vw - 8 - (r.left + w);
      if (r.left + x < 8) x = 8 - r.left;
      setPos({ x, w });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (id: EnglishReader) => {
    setEnglishReader(id);
    speak('I learn German every day.', { lang: 'en', rate: rates.enSentence });   // both have recorded this one
  };

  const changed = (Object.keys(DEFAULT_RATES) as RateKey[]).some(k => rates[k] !== DEFAULT_RATES[k]);

  return (
    <div ref={boxRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => { loadSet('en-nathaniel'); setOpen(o => !o); }}   // his list is there before he is chosen
        aria-expanded={open}
        title="Reading speed and English voice"
        style={{
          background: open ? 'var(--blue)' : 'var(--bg)', color: open ? '#fff' : 'var(--ink2)',
          border: `1px solid ${open ? 'var(--blue)' : 'var(--border)'}`, padding: '5px 11px', borderRadius: 7,
          fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
          display: 'flex', alignItems: 'center', gap: 5,
        }}
      >
        ⏱ Speed &amp; voice{changed && <span style={{ width: 6, height: 6, borderRadius: '50%', background: open ? '#fff' : 'var(--blue)' }} />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Reading speed and voice"
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: pos.x, zIndex: 60,
            width: pos.w, background: 'var(--bg)', border: '1px solid var(--border)',
            borderRadius: 12, boxShadow: '0 12px 32px rgba(15,23,42,0.16)', padding: '12px 14px 10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>Speed and voice</span>
            <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>saved for all pages</span>
          </div>

          <div role="group" aria-label="English voice" style={{ borderTop: '1px solid var(--border)', padding: '9px 0 10px' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink2)', marginBottom: 6 }}>🇬🇧 English voice</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {READERS.map(r => {
                const on = r.id === reader;
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => choose(r.id)}
                    style={{
                      padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left',
                      border: `1px solid ${on ? 'var(--blue)' : 'var(--border)'}`,
                      background: on ? 'var(--blue-bg)' : 'var(--bg)', color: on ? 'var(--blue)' : 'var(--ink2)',
                    }}
                  >
                    <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700 }}>{on ? '✓ ' : ''}{r.name}</span>
                    <span style={{ display: 'block', fontSize: 10.5, color: 'var(--muted)', marginTop: 1 }}>{r.note}</span>
                  </button>
                );
              })}
            </div>
            {reader === 'nathaniel' && (
              <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 6 }}>George reads the cards Nathaniel has not recorded.</div>
            )}
          </div>

          {ROWS.map(row => {
            const v = rates[row.key];
            return (
              <div key={row.key} style={{ padding: '7px 0', borderTop: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <label htmlFor={`rate-${row.key}`} style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink2)' }}>
                    {row.flag} {row.label}
                  </label>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>{speedName(v)}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--blue)', minWidth: 38, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {v.toFixed(2)}×
                    </span>
                    <button
                      type="button"
                      title={`Listen: ${row.sample}`}
                      aria-label={`Test ${row.label} speed`}
                      onClick={() => speak(row.sample, { lang: row.lang, rate: v })}
                      style={{
                        width: 24, height: 24, borderRadius: '50%', border: '1px solid var(--blue-bd)',
                        background: 'var(--blue-bg)', color: 'var(--blue)', fontSize: 10, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
                      }}
                    >▶</button>
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <span aria-hidden style={{ fontSize: 12 }}>🐢</span>
                  <input
                    id={`rate-${row.key}`}
                    type="range" min={RATE_MIN} max={RATE_MAX} step={RATE_STEP} value={v}
                    onChange={e => setRate(row.key, parseFloat(e.target.value))}
                    style={{ flex: 1, accentColor: 'var(--blue)', cursor: 'pointer' }}
                  />
                  <span aria-hidden style={{ fontSize: 12 }}>🐇</span>
                </div>
              </div>
            );
          })}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
            <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>Changes apply from the next word.</span>
            <button
              type="button"
              onClick={resetRates}
              disabled={!changed}
              style={{
                background: 'none', border: 'none', color: changed ? 'var(--blue)' : 'var(--border2)',
                fontSize: 11.5, fontWeight: 600, cursor: changed ? 'pointer' : 'default', fontFamily: 'inherit', padding: 0,
              }}
            >Reset</button>
          </div>
        </div>
      )}
    </div>
  );
}
