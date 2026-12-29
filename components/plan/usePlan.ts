'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useGame } from '@/context/GamificationContext';
import { readStore } from '@/lib/exam';
import { todayKey } from '@/lib/gamification';
import { PATH_LEVELS } from '@/lib/path';
import { loadRoad } from '@/lib/path/useRoad';
import { overview, type Content, type LevelInfo, type Overview, type Results } from '@/lib/plan';

/* What the study plan is made of, loaded when a plan is on screen and then kept. */

export const PLAN_HOME = '/lernplan';

let kept: Content | null = null;
let loading: Promise<Content> | null = null;
function loadContent(): Promise<Content> {
  loading ??= Promise.all([import('@/lib/plan/data.json'), Promise.all(PATH_LEVELS.map(loadRoad))]).then(([info, roads]) => {
    kept = { info: info.default as unknown as Record<string, LevelInfo>, roads: Object.fromEntries(roads.map(r => [r.level, r])) };
    return kept;
  });
  loading.catch(() => { loading = null; });   // a failed load may be tried again
  return loading;
}

/** content is null while it loads, and while `on` is false */
export function useContent(on = true): { content: Content | null; failed: boolean } {
  const [content, setContent] = useState(kept);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!on) return;
    let gone = false;
    loadContent().then(c => { if (!gone) setContent(c); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [on]);
  return { content: on ? content : null, failed };
}

/** What the learner has finished in the app */
export function useResults(): Results {
  const { user } = useAuth();
  const { state: { path } } = useGame();
  const exams = useMemo(() => (typeof window === 'undefined' ? {} : readStore(user?.uid)), [user?.uid]);
  return useMemo(() => ({ path, exams }), [path, exams]);
}

/** The learner's plan as it stands today; null while it loads and when there is none */
export function useOverview(on = true): Overview | null {
  const { state: { plan }, ready } = useGame();
  const { content } = useContent(on && !!plan);
  const results = useResults();
  const today = todayKey();
  return useMemo(() => (ready && plan && content ? overview(plan, content, results, today) : null), [ready, plan, content, results, today]);
}
