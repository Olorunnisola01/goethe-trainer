'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { PLAN_HOME } from '@/components/plan/usePlan';
import { useGame } from '@/context/GamificationContext';
import { useT } from '@/context/LanguageContext';
import { useProgress } from '@/hooks/useProgress';
import { stopAll, warmUpVoices } from '@/lib/cloudVoice';
import {
  EXAM_HOME, MODULE_INFO, PASS, SPEAKING_ROWS, WRITING_ROWS, itemsOf, loadExam, pointsOf, ratePoints, readStore, saveModule,
  type Answers, type ExamEntry, type Module, type Run,
} from '@/lib/exam';
import type { Exam, Item } from '@/lib/exam/types';
import { useRecorder } from '@/lib/exam/useRecorder';
import { Listening } from './Listening';
import { Reading } from './Reading';
import { Speaking } from './Speaking';
import { Writing, tooShort } from './Writing';
import { Clock, Score } from './shared';

/* One module of a model exam, full screen: clock, parts, handing in, result.
   Answers and time are kept, so a module can be left and continued. */

export function ExamPlayer({ entry, mod }: { entry: ExamEntry; mod: Module }) {
  const { user, loading } = useAuth();
  const { t } = useT();
  const [exam, setExam] = useState<Exam | null>(null);
  const [failed, setFailed] = useState(false);
  const [tryNo, setTryNo] = useState(0);
  useEffect(() => {
    let gone = false;
    loadExam(entry).then(x => { if (!gone) setExam(x); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [entry, tryNo]);

  if (failed) return (
    <div className="lp-player"><div className="lp-body"><div className="lp-col lp-end-col">
      <p className="lp-lead">{t('exam.loadError')}</p>
      <button type="button" className="lp-btn" onClick={() => { setFailed(false); setTryNo(n => n + 1); }}>{t('path.retry')}</button>
      <Link className="lp-btn ghost" href={EXAM_HOME}>{t('exam.toHome')}</Link>
    </div></div></div>
  );
  if (!exam || loading) return <div className="lp-player"><div className="lp-loading">{t('path.loading')}</div></div>;
  return <Sitting key={`${mod}-${user?.uid ?? ''}`} exam={exam} entry={entry} mod={mod} uid={user?.uid} />;
}

const allItems = (exam: Exam, mod: Module): Item[][] =>
  mod === 'reading' ? exam.reading.parts.map(itemsOf) : mod === 'listening' ? exam.listening.parts.map(p => p.recs.flatMap(r => r.items)) : [];

function Sitting({ exam, entry, mod, uid }: { exam: Exam; entry: ExamEntry; mod: Module; uid?: string }) {
  const { t } = useT();
  const { record } = useGame();
  const { trackRead } = useProgress(uid ?? null);
  const router = useRouter();
  const fromPlan = useSearchParams().has('plan');   // opened from the study plan: leads back to it
  const mic = useRecorder();
  const info = MODULE_INFO[mod];
  const fresh = (): Run => ({ left: info.min * 60, answers: {} });

  const [run, setRun] = useState<Run>(() => readStore(uid)[`${entry.id}/${mod}`]?.run ?? fresh());
  const [at, setAt] = useState(run.done ? -1 : 0);
  const [asking, setAsking] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const [round, setRound] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const live = useRef(run);

  useEffect(() => { warmUpVoices(); return () => stopAll(); }, []);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [at, run.done]);

  const update = (change: Partial<Run>, draw = true) => {
    live.current = { ...live.current, ...change };
    saveModule(uid, entry.id, mod, { run: live.current });
    if (draw) setRun(live.current);
  };

  const review = !!run.done;
  const items = allItems(exam, mod);
  const flat = items.flat();
  const parts = mod === 'reading' ? exam.reading.parts.length : mod === 'listening' ? exam.listening.parts.length : mod === 'writing' ? 3 : 4;
  // Speaking starts with the time to prepare; after it there is no clock
  const clockOn = !review && (mod !== 'speaking' || at === 0);

  const scoreOf = (answers: Answers): { points?: number; rows: { label: string; got?: number; of: number }[] } => {
    if (flat.length) {
      let n = 0;
      const rows = items.map((list, i) => ({ label: `Teil ${i + 1}`, of: list.length, got: list.filter(x => answers[(n += 1)] === x.a).length }));
      return { points: pointsOf(rows.reduce((s, r) => s + r.got, 0)), rows };
    }
    const rated = (mod === 'writing' ? WRITING_ROWS : SPEAKING_ROWS).map((rows, i) => ({
      label: `${mod === 'writing' ? 'Aufgabe' : 'Teil'} ${i + 1}${mod === 'speaking' && i === 2 ? ' + Aussprache' : ''}`,
      of: rows.reduce((s, r) => s + r.max, 0),
      got: mod === 'writing' && tooShort(exam.writing.tasks[i], answers[`w${i + 1}`]) ? 0 : ratePoints(rows, answers),
    }));
    const all = rated.every(r => r.got !== undefined);
    return { points: all ? Math.round(rated.reduce((s, r) => s + (r.got ?? 0), 0)) : undefined, rows: rated };
  };

  const keepScore = (points: number, first: boolean) => {
    const best = readStore(uid)[`${entry.id}/${mod}`]?.best;
    saveModule(uid, entry.id, mod, { last: points, best: Math.max(points, best ?? 0) });
    if (first) record({ type: info.act, correct: points >= PASS });
  };

  const set = (change: Answers) => {
    const before = scoreOf(live.current.answers).points;
    update({ answers: { ...live.current.answers, ...change } });
    if (!live.current.done || flat.length) return;
    const { points } = scoreOf(live.current.answers);
    if (points !== undefined) keepScore(points, before === undefined);
  };

  const handIn = (late = false) => {
    if (live.current.done) return;
    stopAll(); mic.stop();
    setAsking(false); setTimeUp(late);
    update({ done: true });
    setAt(-1);
    const { points } = scoreOf(live.current.answers);
    if (points === undefined) return;
    keepScore(points, true);
    if (mod === 'reading') trackRead(Math.round(points * .3), 30);
  };

  const restart = () => { mic.clear(); live.current = fresh(); update({}); setRound(r => r + 1); setTimeUp(false); setAt(0); };

  const open = flat.filter((_, i) => run.answers[i + 1] === undefined).length
    + (mod === 'writing' ? exam.writing.tasks.filter((_, i) => !String(run.answers[`w${i + 1}`] ?? '').trim()).length : 0);
  const filled = (i: number) => {
    if (mod === 'writing') return !!String(run.answers[`w${i + 1}`] ?? '').trim();
    if (!flat.length) return false;
    const from = items.slice(0, i).reduce((n, l) => n + l.length, 1);
    return items[i].every((_, k) => run.answers[from + k] !== undefined);
  };
  const go = (i: number) => { setAsking(false); setAt(i); };
  const name = (i: number) => (mod === 'writing' ? `Aufgabe ${i + 1}` : mod === 'speaking' ? (i ? `Teil ${i}` : t('exam.prep')) : `Teil ${i + 1}`);
  const tabs = [...Array(parts).keys()].filter(i => !(review && mod === 'speaking' && i === 0));
  const common = { answers: run.answers, set, review, at };
  const result = review ? scoreOf(run.answers) : null;

  return (
    <div className="lp-player ex" role="region" aria-label={`${info.de}, ${t('exam.title', { n: entry.no })}`}>
      <header className="lp-top">
        <button type="button" className="lp-icon" onClick={() => router.push(fromPlan ? PLAN_HOME : EXAM_HOME)} aria-label={t('exam.leave')}>✕</button>
        <div className="ex-top-title"><b>{info.icon} {info.de}</b><small>{t('exam.title', { n: entry.no })}</small></div>
        {clockOn && <Clock key={round} from={run.left} onSave={left => update({ left }, false)} onEnd={() => (mod === 'speaking' ? go(1) : handIn(true))} />}
      </header>
      <nav className="ex-tabs" aria-label={t('exam.parts')}>
        {review && <button type="button" aria-current={at === -1 ? 'step' : undefined} onClick={() => go(-1)}>{t('exam.result')}</button>}
        {tabs.map(i => <button key={i} type="button" aria-current={at === i ? 'step' : undefined} onClick={() => go(i)}>{name(i)}{!review && filled(i) && <span aria-label={t('exam.filled')}> ✓</span>}</button>)}
      </nav>
      <div className="lp-body" ref={body}>
        {at === -1 && result ? (
          <Score points={result.points} rows={result.rows}
            note={timeUp ? t('exam.timeUp') : flat.length ? t('exam.rightOf', { n: result.rows.reduce((s, r) => s + (r.got ?? 0), 0), of: 30 }) : t(result.points === undefined ? 'exam.rateHow' : 'exam.rated')}>
            <button type="button" className="lp-btn" onClick={() => go(tabs[0])}>{t(flat.length ? 'exam.check' : 'exam.compare')}</button>
            <button type="button" className="lp-btn ghost" onClick={restart}>{t('exam.retry')}</button>
            {fromPlan ? <Link className="lp-btn ghost" href={PLAN_HOME}>Back to your study plan</Link> : <Link className="lp-btn ghost" href={EXAM_HOME}>{t('exam.toHome')}</Link>}
          </Score>
        ) : mod === 'reading' ? <Reading data={exam.reading.parts} {...common} />
          : mod === 'listening' ? <Listening data={exam.listening.parts} entry={entry} heard={run.heard ?? []} onHeard={id => update({ heard: [...(live.current.heard ?? []), id] })} {...common} />
            : mod === 'writing' ? <Writing data={exam.writing.tasks} {...common} />
              : <Speaking data={exam.speaking} entry={entry} mic={mic} {...common} />}
      </div>
      {at !== -1 && (
        <div className="lp-foot">
          {asking && <p className="ex-ask" role="status">{open ? t(mod === 'writing' ? 'exam.openTasks' : 'exam.open', { n: open }) : t('exam.sure')}</p>}
          <div className="lp-foot-row">
            {asking
              ? <><button type="button" className="lp-btn ghost ex-half" onClick={() => setAsking(false)}>{t('exam.notYet')}</button><button type="button" className="lp-btn" onClick={() => handIn()}>{t('exam.handIn')}</button></>
              : <>
                {at > tabs[0] && <button type="button" className="lp-btn ghost" onClick={() => go(at - 1)} aria-label={t('path.back')}>←</button>}
                {at < parts - 1
                  ? <button type="button" className="lp-btn" onClick={() => go(at + 1)}>{name(at + 1)} →</button>
                  : review
                    ? <button type="button" className="lp-btn" onClick={() => go(-1)}>{t('exam.result')}</button>
                    : <button type="button" className="lp-btn green" onClick={() => (mod === 'speaking' ? handIn() : setAsking(true))}>{t(mod === 'speaking' ? 'exam.finish' : 'exam.handIn')}</button>}
              </>}
          </div>
        </div>
      )}
    </div>
  );
}
