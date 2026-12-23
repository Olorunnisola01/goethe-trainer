'use client';

import Link from 'next/link';
import { useGame } from '@/context/GamificationContext';
import { useT } from '@/context/LanguageContext';
import { currentLesson, getPath, lessonHref, pathHref, pathPercent } from '@/lib/path';

/** Home page: where the learner is on the path, one tap from the next lesson */
export function PathCard({ level }: { level: string }) {
  const path = getPath(level)!;
  const { state, ready } = useGame();
  const { t, lang } = useT();
  const progress = ready ? state.path : {};
  const now = currentLesson(path, progress);
  const percent = pathPercent(path, progress);
  const fresh = Object.keys(progress).length === 0;

  return (
    <section className="lp-home">
      <div className="lp-home-text">
        <Link href={pathHref(level)} className="lp-home-title">🗺️ {t('path.home.title', { level })}</Link>
        {fresh
          ? <p>{t('path.home.new', { level })}</p>
          : <p>{now ? <>{t('path.home.next')}: <b>{now.title[lang]}</b></> : t('path.end.level', { level })}</p>}
        <div className="lp-map-bar"><div className="lp-bar"><span style={{ width: `${percent}%` }} /></div><b>{percent} %</b></div>
      </div>
      <Link className="lp-go-btn" href={now && !fresh ? lessonHref(now.id) : pathHref(level)}>{fresh ? t('path.start') : t('path.continue')}</Link>
    </section>
  );
}
