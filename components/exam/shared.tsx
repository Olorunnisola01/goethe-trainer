'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/context/LanguageContext';
import { MARKS, PASS, clock, ratePoints, type Answers, type Criterion } from '@/lib/exam';
import type { Item } from '@/lib/exam/types';

/** What every module gets from the player around it */
export interface ModuleProps<T> {
  data: T;
  answers: Answers;
  set: (change: Answers) => void;
  review: boolean;
  at: number;                     // the open part; -1 is the result
}

/* ── Clock ──────────────────────────────────────────────────────────────── */

/** Counts down while it is on the screen; leaving the page stops it */
export function Clock({ from, onSave, onEnd }: { from: number; onSave: (left: number) => void; onEnd: () => void }) {
  const { t } = useT();
  const [left, setLeft] = useState(from);
  const calls = useRef({ onSave, onEnd });
  useEffect(() => { calls.current = { onSave, onEnd }; });
  useEffect(() => {
    const until = Date.now() + from * 1000;
    let last = from;
    const id = setInterval(() => {
      const now = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if (now === last && now) return;
      last = now;
      setLeft(now);
      if (now % 5 === 0) calls.current.onSave(now);
      if (!now) { clearInterval(id); calls.current.onEnd(); }
    }, 250);
    return () => { clearInterval(id); calls.current.onSave(last); };
    // Starts once with the time that was left
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <span className={`ex-clock${left <= 300 ? ' low' : ''}`} role="timer" aria-label={t('exam.timeLeft')}>⏱ {clock(left)}</span>;
}

/* ── Instructions ───────────────────────────────────────────────────────── */

export function Task({ task, instr, min, lead }: { task: string; instr: string; min?: number; lead?: string }) {
  const { t } = useT();
  return (
    <div className="ex-task">
      <p className="ex-task-en">{task}{min ? <span>{t('exam.about', { n: min })}</span> : null}</p>
      <p className="ex-task-de" lang="de">{instr}</p>
      {lead && <p className="ex-lead" lang="de">{lead}</p>}
    </div>
  );
}

/** Text with the quotes that prove the answers marked */
export function Marked({ text, quotes }: { text: string; quotes?: (string | undefined)[] }) {
  const out: ReactNode[] = [];
  let rest = text;
  for (;;) {
    const hit = (quotes ?? []).filter((q): q is string => !!q).map(q => ({ q, i: rest.indexOf(q) })).filter(x => x.i >= 0).sort((a, b) => a.i - b.i)[0];
    if (!hit) break;
    out.push(rest.slice(0, hit.i), <mark key={out.length}>{hit.q}</mark>);
    rest = rest.slice(hit.i + hit.q.length);
  }
  return <>{out}{rest}</>;
}

/* ── Questions ──────────────────────────────────────────────────────────── */

type Pick = { value: number | boolean; label: ReactNode; letter?: string; off?: boolean; name?: string };

/** One numbered task with its options; after handing in with the right answer and the reason */
export function Question({ n, item, picks, value, onPick, review, row, children }: {
  n: number; item: Item; picks: Pick[]; value: Answers[string] | undefined; onPick: (v: number | boolean) => void;
  review: boolean; row?: 'wide' | 'small'; children?: ReactNode;
}) {
  const { t } = useT();
  const right = value === item.a;
  return (
    <section className={`ex-q${review ? (right ? ' ok' : ' no') : ''}`} aria-label={t('exam.questionNo', { n })}>
      <div className="ex-q-head">
        <b className="ex-no">{n}</b>
        <div lang="de">{children ?? item.q}</div>
      </div>
      <div className={`ex-picks${row ? ` ${row}` : ''}`} role="radiogroup" aria-label={t('exam.questionNo', { n })}>
        {picks.map(p => {
          const on = value === p.value;
          const mark = review ? (p.value === item.a ? ' ok' : on ? ' no' : '') : on ? ' sel' : p.off ? ' off' : '';
          return (
            <button key={String(p.value)} type="button" role="radio" aria-checked={on} aria-label={p.name} disabled={review}
              className={`ex-pick${mark}`} onClick={() => onPick(p.value)} lang="de">
              {p.letter && <b>{p.letter}</b>}{p.label}
            </button>
          );
        })}
      </div>
      {review && (
        <div className="ex-why">
          <p><b>{right ? `✓ ${t('exam.right')}` : value === undefined ? `✗ ${t('exam.noAnswer')}` : `✗ ${t('exam.wrong')}`}</b> {item.e}</p>
          {item.ev && <p className="ex-ev" lang="de">{item.ev}</p>}
        </div>
      )}
    </section>
  );
}

export const TRUE_FALSE: Pick[] = [{ value: true, label: 'Richtig' }, { value: false, label: 'Falsch' }];
export const YES_NO: Pick[] = [{ value: true, label: 'Ja' }, { value: false, label: 'Nein' }];
export const optionPicks = (o: string[]): Pick[] => o.map((label, i) => ({ value: i, label, letter: 'abc'[i] }));

/* ── The learner's own marks for writing and speaking ───────────────────── */

export function Rating({ rows, answers, set, ask }: { rows: Criterion[]; answers: Answers; set: (c: Answers) => void; ask: (key: string) => string }) {
  const { t } = useT();
  const points = ratePoints(rows, answers);
  const max = rows.reduce((n, r) => n + r.max, 0);
  return (
    <section className="ex-rate">
      <h3>{t('exam.rate')}<span>{points === undefined ? '…' : fmt(points)} / {max}</span></h3>
      {rows.map(r => (
        <div key={r.id} className="ex-rate-row">
          <p><b lang="de">{r.de}</b> {ask(r.key)}</p>
          <div role="radiogroup" aria-label={r.de}>
            {MARKS.map((_, i) => (
              <button key={i} type="button" role="radio" aria-checked={answers[r.id] === i} className={answers[r.id] === i ? 'on' : ''} onClick={() => set({ [r.id]: i })}>
                <b>{'ABCDE'[i]}</b>{t(`exam.mark${i}`)}
              </button>
            ))}
          </div>
        </div>
      ))}
      {points === 0 && rows.some(r => r.gate && answers[r.id] === 4) && <p className="ex-note">{t('exam.gate')}</p>}
    </section>
  );
}
export const fmt = (n: number) => String(Math.round(n * 10) / 10);

/* ── Result ─────────────────────────────────────────────────────────────── */

export function Score({ points, rows, note, children }: { points?: number; rows: { label: string; got?: number; of: number }[]; note?: string; children?: ReactNode }) {
  const { t } = useT();
  const passed = points !== undefined && points >= PASS;
  return (
    <div className="ex-col">
      <section className={`ex-score${points === undefined ? '' : passed ? ' ok' : ' no'}`}>
        <p className="ex-score-n">{points ?? '…'}<span> / 100</span></p>
        <h2>{points === undefined ? t('exam.rateFirst') : passed ? t('exam.passed') : t('exam.failed', { n: PASS - points })}</h2>
        {note && <p>{note}</p>}
        <div className="ex-bar" aria-hidden="true"><span style={{ width: `${points ?? 0}%` }} /><i style={{ left: `${PASS}%` }} /></div>
        <p className="ex-bar-note">{t('exam.passMark', { n: PASS })}</p>
      </section>
      <ul className="ex-parts">
        {rows.map(r => (
          <li key={r.label}><span>{r.label}</span><div><i style={{ width: `${((r.got ?? 0) / r.of) * 100}%` }} /></div><b>{r.got === undefined ? '…' : fmt(r.got)} / {r.of}</b></li>
        ))}
      </ul>
      {children}
    </div>
  );
}
