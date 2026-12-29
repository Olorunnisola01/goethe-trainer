'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useGame } from '@/context/GamificationContext';
import { useT } from '@/context/LanguageContext';
import { stopAll, warmUpVoices } from '@/lib/cloudVoice';
import {
  PASS_MARK, PATH_LEVELS, SKIPPED, currentLesson, findLesson, isDone, isOpen, lessonHref, levelOf, loadChapter, nextLevel, pathHref,
  readStep, saveLevel, saveStep, settled, type LessonPlace, type PathProgress,
} from '@/lib/path';
import type { ChapterContent, Step } from '@/lib/path/types';
import { useRoad } from '@/lib/path/useRoad';
import { nextToday, planHas, type PlanItem } from '@/lib/plan';
import { PLAN_HOME, useOverview } from '@/components/plan/usePlan';
import { AutoSound, Frame, Next } from './Frame';
import type { Miss, QuizResult } from './QuizRunner';
import { StepView } from './Steps';

/* One lesson of the learning path, full screen: step after step, then the result
   and the way on to the next lesson. */

const SOUND = 'dlpath_sound';

export function LessonPlayer() {
  const params = useSearchParams();
  const id = params.get('id') ?? '';
  const level = levelOf(id);
  const { road, failed } = useRoad(level);
  const { ready } = useGame();
  const { t } = useT();
  if (failed) return <Message text={t('path.loadError')} href={pathHref(level)} onRetry={() => window.location.reload()} />;
  if (!ready || (!road && PATH_LEVELS.includes(level))) return <div className="lp-player" />;
  const place = road && findLesson(road, id);
  if (!place) return <Message text={t('path.unknown')} href={pathHref(road ? level : PATH_LEVELS[0])} />;
  return <Lesson key={id} place={place} fromPlan={params.has('plan')} />;
}

function Message({ text, href, onRetry }: { text: string; href: string; onRetry?: () => void }) {
  const { t } = useT();
  return (
    <div className="lp-player">
      <div className="lp-body"><div className="lp-col lp-end-col">
        <p className="lp-lead">{text}</p>
        {onRetry && <button type="button" className="lp-btn" onClick={onRetry}>{t('path.retry')}</button>}
        <Link className={`lp-btn${onRetry ? ' ghost' : ''}`} href={href}>{t('path.toPath')}</Link>
      </div></div>
    </div>
  );
}

interface Result { score: number; passed: boolean; right: number; total: number; missed: Miss[] }

/** fromPlan: opened from the study plan, which is where it leads back to */
function Lesson({ place, fromPlan }: { place: LessonPlace; fromPlan: boolean }) {
  const { path, chapter, chapterNo, lesson } = place;
  const { t, lang } = useT();
  const { state, finishLessons, markPerfectQuiz } = useGame();
  const router = useRouter();

  const [locked] = useState(() => !isOpen(place, settled(path, state.path)) && !planHas(state.plan, path.level, chapter.id, lesson.type));
  const plan = useOverview(fromPlan);
  const [resume] = useState(() => readStep(lesson.id));
  const [content, setContent] = useState<ChapterContent | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [at, setAt] = useState(resume && resume.step < lesson.steps ? resume.step : 0);
  const [share, setShare] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const tally = useRef<QuizResult>({ right: resume?.right ?? 0, total: resume?.total ?? 0, missed: [] });
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND) !== 'off');

  useEffect(() => { warmUpVoices(); return () => stopAll(); }, []);
  useEffect(() => { saveLevel(path.level); }, [path.level]);
  useEffect(() => {
    if (locked) return;
    let gone = false;
    loadChapter(path, chapter.id).then(c => { if (!gone) setContent(c); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [path, chapter.id, locked, attempt]);

  const road = pathHref(path.level);
  if (locked) return <Message text={t('path.locked')} href={road} />;
  if (failed) return <Message text={t('path.loadError')} href={road} onRetry={() => { setFailed(false); setAttempt(a => a + 1); }} />;

  const steps: Step[] = content?.lessons[lesson.id] ?? [];

  const finish = () => {
    const { right, total, missed } = tally.current;
    const score = total ? Math.round((right / total) * 100) : 100;
    const passed = lesson.type !== 'test' || score >= PASS_MARK;
    if (passed) {
      const done: PathProgress = { [lesson.id]: score };
      // A passed chapter test also closes what was left out in the chapter
      if (lesson.type === 'test') for (const l of chapter.lessons) if (!isDone(state.path, l.id) && l.id !== lesson.id) done[l.id] = SKIPPED;
      finishLessons(done);
      if (score === 100 && total >= 5) markPerfectQuiz();
    }
    saveStep(null);
    setResult({ score, passed, right, total, missed });
  };

  const stepDone = (r?: QuizResult) => {
    stopAll();
    if (r) {
      const s = tally.current;
      tally.current = { right: s.right + r.right, total: s.total + r.total, missed: [...s.missed, ...r.missed] };
    }
    setShare(0);
    if (at + 1 >= steps.length) { finish(); return; }
    setAt(at + 1);
    saveStep({ id: lesson.id, step: at + 1, right: tally.current.right, total: tally.current.total });
  };

  const restart = () => { tally.current = { right: 0, total: 0, missed: [] }; setResult(null); setAt(0); setShare(0); setAttempt(a => a + 1); };
  const toggleSound = () => {
    if (sound) stopAll();
    try { localStorage.setItem(SOUND, sound ? 'off' : 'on'); } catch { /* ignore */ }
    setSound(!sound);
  };
  const done = result ? 1 : steps.length ? (at + share) / steps.length : 0;

  return (
    <AutoSound.Provider value={sound}>
      <div className="lp-player" role="region" aria-label={lesson.title[lang]}>
        <header className="lp-top">
          <button type="button" className="lp-icon" onClick={() => router.push(fromPlan ? PLAN_HOME : road)} aria-label={t('path.close')}>✕</button>
          <div className="lp-top-mid">
            <div className="lp-top-title">{t('path.chapter', { n: chapterNo })} · {lesson.title[lang]}</div>
            <div className="lp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)}><span style={{ width: `${done * 100}%` }} /></div>
          </div>
          <button type="button" className="lp-icon" onClick={toggleSound} aria-pressed={sound} aria-label={t('path.autoSound')} title={t('path.autoSound')}>{sound ? '🔊' : '🔇'}</button>
        </header>
        {result
          ? <Finished place={place} result={result} onRestart={restart} plan={fromPlan ? { next: plan && nextToday(plan, lesson.id) } : undefined} />
          : content && steps[at]
            ? <StepView key={`${attempt}-${at}`} step={steps[at]} content={content} onProgress={setShare} onDone={stepDone} />
            : <div className="lp-body"><div className="lp-loading">{t('path.loading')}</div></div>}
      </div>
    </AutoSound.Provider>
  );
}

/** plan: the lesson was opened from the study plan; next is what comes after it today */
function Finished({ place, result, onRestart, plan }: { place: LessonPlace; result: Result; onRestart: () => void; plan?: { next: PlanItem | null } }) {
  const { path, chapter, chapterNo, lesson } = place;
  const { t, lang } = useT();
  const { state } = useGame();
  const router = useRouter();
  const { score, passed, right, total, missed } = result;
  // The next open lesson; a repeated lesson leads back to where the learner really is
  const next = currentLesson(path, settled(path, state.path));
  const after = next ? undefined : nextLevel(path.level);
  const chapterDone = passed && chapter.lessons.every(l => isDone(state.path, l.id)) && lesson.type === 'test';

  const icon = !passed ? '💪' : !next ? '🏆' : chapterDone ? '🎉' : score >= 80 ? '⭐' : '✅';
  const title = !passed ? t('path.end.failed')
    : !next ? t('path.end.level', { level: path.level })
      : chapterDone ? t('path.end.chapter', { n: chapterNo })
        : t('path.end.lesson');
  // Same page, only the address changes: router.replace() does nothing here in the static
  // export, while Next follows the history call at once (and it works offline too)
  const onward = () => { if (!next) router.push(pathHref(after ?? path.level)); else window.history.replaceState(null, '', lessonHref(next.id)); };
  const planned = plan?.next;
  const inPlan = () => { if (planned?.kind === 'lesson') window.history.replaceState(null, '', planned.href); else router.push(planned?.href ?? PLAN_HOME); };

  return (
    <Frame foot={
      <div className="lp-foot-col">
        {passed && plan
          ? <Next onNext={inPlan} label={planned ? `Next in your plan: ${planned.de}` : 'Back to your study plan'} />
          : passed
          ? <Next onNext={onward} label={next ? t('path.end.next', { title: next.title[lang] }) : after ? t('path.end.nextLevel', { level: after }) : t('path.toPath')} />
          : <Next onNext={onRestart} label={t('path.end.tryAgain')} />}
        <div className="lp-foot-links">
          {!plan ? <Link href={pathHref(path.level)}>{t('path.toPath')}</Link> : (planned || !passed) && <Link href={PLAN_HOME}>Back to your study plan</Link>}
          {passed && <button type="button" onClick={onRestart}>{t('path.end.repeat')}</button>}
        </div>
      </div>
    }>
      <div className="lp-end-col">
        <div className="lp-end-icon" aria-hidden="true">{icon}</div>
        <h2 className="lp-h2">{title}</h2>
        <p className="lp-lead">{chapterDone ? chapter.title[lang] : lesson.title[lang]}</p>
        {total > 0 && <p className={`lp-score${passed ? '' : ' no'}`}>{score} %<small>{t('path.end.first', { n: right, of: total })}</small></p>}
        {!passed && <p className="lp-sub">{t('path.end.need', { n: PASS_MARK })}</p>}
        {passed && !next && <p className="lp-sub">{t('path.end.levelText')}</p>}
        {passed && plan && !planned && <p className="lp-sub">That was everything your study plan has for today.</p>}
        {missed.filter(m => m.a).length > 0 && (
          <section className="lp-card lp-missed">
            <h3 className="lp-h3">{t('path.end.look')}</h3>
            {missed.filter(m => m.a).map((m, i) => <p key={i}><span>{m.q}</span><b>{m.a}</b></p>)}
          </section>
        )}
      </div>
    </Frame>
  );
}
