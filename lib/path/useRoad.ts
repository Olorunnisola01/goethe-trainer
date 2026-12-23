'use client';

import { useEffect, useState } from 'react';
import type { PathInfo } from './types';

/* The roadmap of one level, loaded when it is needed and then kept. */

const FILES: Record<string, () => Promise<{ default: unknown }>> = {
  A1: () => import('./a1.json'),
  A2: () => import('./a2.json'),
  B1: () => import('./b1.json'),
  B2: () => import('./b2.json'),
};
const kept = new Map<string, PathInfo>();

export async function loadRoad(level: string): Promise<PathInfo> {
  const road = kept.get(level) ?? (await FILES[level]()).default as PathInfo;
  kept.set(level, road);
  return road;
}

/** road is null while it loads; an unknown level stays null */
export function useRoad(level: string): { road: PathInfo | null; failed: boolean } {
  const [got, setGot] = useState<PathInfo | null>(null);
  const [failed, setFailed] = useState('');
  const road = got?.level === level ? got : kept.get(level) ?? null;
  useEffect(() => {
    if (!FILES[level]) return;
    let gone = false;
    loadRoad(level).then(r => { if (!gone) setGot(r); }, () => { if (!gone) setFailed(level); });
    return () => { gone = true; };
  }, [level]);
  return { road, failed: !road && failed === level };
}
