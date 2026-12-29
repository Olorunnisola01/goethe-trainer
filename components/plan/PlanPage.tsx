'use client';

import { useState } from 'react';
import { useGame } from '@/context/GamificationContext';
import { PlanSetup } from './PlanSetup';
import { PlanView } from './PlanView';
import { useContent } from './usePlan';
import s from './plan.module.css';

/* The page /lernplan: the setup until there is a plan, then the plan. In English in
   every language of the site; only the names of lessons and practice are German. */
export function PlanPage() {
  const { state: { plan }, ready } = useGame();
  const { content, failed } = useContent();
  const [setup, setSetup] = useState<'' | 'change' | 'next'>('');

  if (failed) return (
    <div className={s.page}><div className={`${s.wrap} ${s.message}`}>
      <p>The study plan could not be loaded. Please check your connection.</p>
      <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => window.location.reload()}>Try again</button>
    </div></div>
  );
  if (!ready || !content) return <div className={s.page} aria-busy="true" />;
  const show = (what: typeof setup) => { setSetup(what); window.scrollTo(0, 0); };
  return (
    <div className={s.page} lang="en">
      {plan && !setup
        ? <PlanView plan={plan} content={content} onChange={() => show('change')} onNext={() => show('next')} />
        : <PlanSetup key={setup} content={content} plan={plan} next={setup === 'next'} onDone={() => show('')} />}
    </div>
  );
}
