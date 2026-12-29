'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Check } from 'lucide-react';
import { useGame } from '@/context/GamificationContext';
import { PLAN_HOME } from './usePlan';
import s from './return.module.css';

/* Practice opened from the study plan (?plan=<id of the item>): the top bar of the page
   leads back to the plan and ticks the practice off. */

const usePlanItem = () => useSearchParams().get('plan');

export function PlanBack() {
  if (!usePlanItem()) return null;
  return <Link href={PLAN_HOME} className={s.back}><ArrowLeft size={16} aria-hidden="true" />Study plan</Link>;
}

export function PlanTick() {
  const id = usePlanItem();
  const { state: { plan }, changePlan } = useGame();
  if (!id || !plan) return null;
  const done = plan.ticks.includes(id);
  const toggle = () => changePlan(p => p && { ...p, ticks: done ? p.ticks.filter(x => x !== id) : [...p.ticks, id] });
  return (
    <button type="button" className={s.tick} aria-pressed={done} onClick={toggle}>
      <Check size={16} strokeWidth={2.6} aria-hidden="true" />{done ? 'Done' : 'Mark as done'}
    </button>
  );
}
