'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useGame } from '@/context/GamificationContext';
import { useT } from '@/context/LanguageContext';
import { PATH_LEVELS, countDone, currentLesson, lessonHref, pathHref, pathPercent, saveLevel, settled, startLevel } from '@/lib/path';
import { useRoad } from '@/lib/path/useRoad';

/** Home page: where the learner is on the path, one tap from the next lesson */
export function PathCard() {
  const { state, ready } = useGame();
  const { t, lang } = useT();
  const [picked, setPicked] = useState<string | null>(null);
  const level = picked ?? (ready ? startLevel(state.path) : '');   // '': not known yet
  const { road } = useRoad(level);

  const progress = road ? settled(road, state.path) : {};
  const now = road && currentLesson(road, progress);
  const fresh = !!road && countDone(road.chapters.flatMap(c => c.lessons), progress) === 0;
  const percent = road ? pathPercent(road, progress) : 0;
  const pick = (l: string) => { setPicked(l); saveLevel(l); };

  // Until level and progress are known the card keeps its size and stays quiet, so nothing jumps
  return (
    <section className={`lp-home${road ? '' : ' wait'}`}>
      <div className="lp-home-text">
        <div className="lp-home-head">
          <Link href={pathHref(level || PATH_LEVELS[0])} className="lp-home-title">🗺️ {t('path.home.title')}</Link>
          <div className="lp-levels" role="group" aria-label={t('path.levels')}>
            {PATH_LEVELS.map(l => <button key={l} type="button" aria-pressed={l === level} onClick={() => pick(l)}>{l}</button>)}
          </div>
        </div>
        <p>{fresh || !road
          ? t('path.home.new', { level: level || PATH_LEVELS[0] })
          : now ? <>{t('path.home.next')}: <b>{now.title[lang]}</b></> : t('path.end.level', { level })}</p>
        <div className="lp-map-bar"><div className="lp-bar"><span style={{ width: `${percent}%` }} /></div><b>{percent} %</b></div>
      </div>
      <Link className="lp-go-btn" href={now && !fresh ? lessonHref(now.id) : pathHref(level || PATH_LEVELS[0])}>{fresh ? t('path.start') : t('path.continue')}</Link>
    </section>
  );
}
