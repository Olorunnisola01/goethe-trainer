'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useGame } from '@/context/GamificationContext';
import { useT } from '@/context/LanguageContext';
import {
  PATH_LEVELS, SKIPPED, countDone, currentLesson, isDone, lessonHref, nextLevel, pathHref, pathPercent, saveLevel, settled, type PathProgress,
} from '@/lib/path';
import type { ChapterInfo, LessonInfo, LessonType, PathInfo } from '@/lib/path/types';
import { loadRoad } from '@/lib/path/useRoad';

export const LESSON_ICON: Record<LessonType, string> = {
  words: '📚', grammar: '🏗', verbs: '🔡', phrases: '💬', reading: '📖',
  listening: '🎧', speaking: '🎙', exam: '📝', review: '🔁', test: '🏆',
};

/** The level as one road: chapters under each other, lessons as stops */
export function PathRoadmap({ path }: { path: PathInfo }) {
  const { state, ready } = useGame();
  const { t, lang } = useT();
  // Until the saved progress is read, show the road without marks (same height, no jump)
  const progress: PathProgress = ready ? settled(path, state.path) : {};
  const now = ready ? currentLesson(path, progress) : null;
  const nowChapter = now ? path.chapters.findIndex(c => c.lessons.includes(now)) : -1;
  const percent = pathPercent(path, progress);
  const started = countDone(path.chapters[0].lessons, progress) > 0;
  const c = path.counts;
  const after = nextLevel(path.level);

  // The home page opens with this level, and its lessons open without waiting
  useEffect(() => { saveLevel(path.level); loadRoad(path.level).catch(() => { /* the lesson tries again */ }); }, [path.level]);

  return (
    <div className="lp-map">
      <nav className="lp-levels" aria-label={t('path.levels')}>
        {PATH_LEVELS.map(l => <Link key={l} href={pathHref(l)} aria-current={l === path.level ? 'page' : undefined}>{l}</Link>)}
      </nav>
      <header className="lp-map-head">
        <h2>{path.title[lang]}</h2>
        <div className="lp-map-bar"><div className="lp-bar"><span style={{ width: `${percent}%` }} /></div><b>{percent} %</b></div>
        <p>{t('path.intro', { chapters: path.chapters.length, lessons: c.lessons, words: c.words })}</p>
      </header>

      {ready && (now ? (
        <Link className="lp-go" href={lessonHref(now.id)}>
          <LessonPicture lesson={now} />
          <span className="lp-go-text">
            <small>{t('path.chapter', { n: nowChapter + 1 })} · {path.chapters[nowChapter].title[lang]}</small>
            <b>{now.title[lang]}</b>
            <small><LessonFacts lesson={now} /></small>
          </span>
          <span className="lp-go-btn">{started ? t('path.continue') : t('path.start')}</span>
        </Link>
      ) : (
        <div className="lp-go done"><span className="lp-go-text"><b>🏆 {t('path.end.level', { level: path.level })}</b><small>{t('path.end.levelText')}</small></span>{after && <Link className="lp-go-btn" href={pathHref(after)}>{t('path.end.nextLevel', { level: after })}</Link>}</div>
      ))}

      {path.chapters.map((ch, i) => <Chapter key={ch.id} chapter={ch} no={i + 1} now={now} progress={progress} current={i === nowChapter} />)}
    </div>
  );
}

function LessonPicture({ lesson }: { lesson: LessonInfo }) {
  return (
    <span className={`lp-stop-pic ${lesson.type}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- static export: small pre-sized WebP files */}
      {lesson.img ? <img src={lesson.img} alt="" loading="lazy" /> : LESSON_ICON[lesson.type]}
    </span>
  );
}

/** "Grammar · 🎬 2 videos · 18 min" */
function LessonFacts({ lesson: { type, videos, min } }: { lesson: LessonInfo }) {
  const { t } = useT();
  return (
    <>
      {t(`path.type.${type}`)} · {videos && <><span className="lp-video">🎬 {videos > 1 ? t('path.videos', { n: videos }) : t('path.video')}</span> · </>}{t('path.min', { n: min })}
    </>
  );
}

function Chapter({ chapter, no, now, progress, current }: { chapter: ChapterInfo; no: number; now: LessonInfo | null; progress: PathProgress; current: boolean }) {
  const { t, lang } = useT();
  const [choice, setChoice] = useState<boolean | null>(null);   // null: open while it is the current chapter
  const open = choice ?? current;
  const done = countDone(chapter.lessons, progress);
  const complete = done === chapter.lessons.length;
  const [hint, setHint] = useState('');

  const test = chapter.lessons[chapter.lessons.length - 1];
  return (
    <section className={`lp-ch${current ? ' current' : ''}${complete ? ' complete' : ''}`}>
      <button type="button" className="lp-ch-head" aria-expanded={open} onClick={() => setChoice(!open)}>
        <span className="lp-ch-icon" aria-hidden="true">{complete ? '✓' : chapter.icon}</span>
        <span className="lp-ch-text">
          <b>{t('path.chapter', { n: no })}: {chapter.title[lang]}</b>
          <small>{t('path.lessonsDone', { n: done, of: chapter.lessons.length })}</small>
        </span>
        <span className={`lp-chev${open ? ' open' : ''}`} aria-hidden="true">▾</span>
      </button>

      {open && (
        <>
          <ol className="lp-road">
            {chapter.lessons.map(l => {
              const score = progress[l.id];
              const isNow = now?.id === l.id;
              const reachable = isDone(progress, l.id) || isNow || (current && l.type === 'test');
              const inner = (
                <>
                  <LessonPicture lesson={l} />
                  <span className="lp-stop-text">
                    <b>{l.title[lang]}</b>
                    <small>
                      <LessonFacts lesson={l} />
                      {score !== undefined && ` · ${score === SKIPPED ? t('path.skipped') : `${score} %`}`}
                    </small>
                  </span>
                  <span className="lp-stop-mark" aria-hidden="true">{score !== undefined ? '✓' : isNow ? '▶' : reachable ? '' : '🔒'}</span>
                </>
              );
              const cls = `lp-stop ${l.type}${score !== undefined ? ' done' : ''}${isNow ? ' now' : ''}${reachable ? '' : ' locked'}`;
              return (
                <li key={l.id} className={cls}>
                  {reachable
                    ? <Link href={lessonHref(l.id)} aria-current={isNow ? 'step' : undefined}>{inner}</Link>
                    : <button type="button" aria-disabled="true" onClick={() => setHint(l.id)}>{inner}</button>}
                  {hint === l.id && now && <p className="lp-lock-hint" role="status">{t('path.lockHint', { title: now.title[lang] })}</p>}
                </li>
              );
            })}
          </ol>
          {current && !isDone(progress, test.id) && now?.id !== test.id && (
            <Link className="lp-skip" href={lessonHref(test.id)}>⏩ {t('path.skip', { n: no })}</Link>
          )}
        </>
      )}
    </section>
  );
}
