'use client';

/* eslint-disable @next/next/no-img-element -- static export: pictures are small pre-sized WebP files */

import type { CSSProperties } from 'react';
import Link from 'next/link';
import {
  BookOpen, Blocks, Check, ChevronRight, ClipboardCheck, GraduationCap, Headphones, LibraryBig, MessageSquareQuote, PenLine, RefreshCw, RotateCcw,
  type LucideIcon,
} from 'lucide-react';
import { SKILL_NAME, dateText, hours, type PlanChapter, type PlanItem, type SkillId } from '@/lib/plan';
import s from './plan.module.css';

export const SKILL_ICON: Record<SkillId | 'review', LucideIcon> = {
  words: LibraryBig, grammar: Blocks, verbs: RefreshCw, phrases: MessageSquareQuote, reading: BookOpen,
  listening: Headphones, speaking: PenLine, exam: GraduationCap, review: RotateCcw,
};

export const LEVEL_NAME: Record<string, string> = { A1: 'Beginner', A2: 'Elementary', B1: 'Intermediate', B2: 'Upper intermediate' };
/** Colours of a level as --lv, --lv-bg and --lv-bd */
export const levelColor = (level: string) => {
  const c = level.toLowerCase();
  return { '--lv': `var(--${c})`, '--lv-bg': `var(--${c}-bg)`, '--lv-bd': `var(--${c}-bd)` } as CSSProperties;
};
export const LevelTag = ({ level }: { level: string }) => <span className={s.level} style={levelColor(level)}>{level}</span>;

export function Bar({ value, of, label }: { value: number; of: number; label: string }) {
  const share = of ? Math.min(1, value / of) : 0;
  return <div className={s.bar} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}><i style={{ width: `${share * 100}%` }} /></div>;
}

/** Picture of a chapter; the model exams have a sign instead */
export function ChapterPicture({ chapter }: { chapter: PlanChapter }) {
  return chapter.img ? <img className={s.pic} src={chapter.img} alt="" loading="lazy" /> : <span className={s.pic}><GraduationCap size={20} aria-hidden="true" /></span>;
}
export const chapterLabel = (c: PlanChapter) => (c.id.startsWith('exam-') ? `${c.level} model exam` : `${c.level} chapter ${c.no}`);

const kindName = (x: PlanItem) => (x.type === 'test' ? 'Chapter test' : x.type === 'review' ? 'Revision' : x.kind === 'extra' ? `Extra practice: ${SKILL_NAME[x.skill].toLowerCase()}` : SKILL_NAME[x.skill]);

/** What it is, in English. Lessons called "Verbs: gehen, …" or "Reading practice" say it only once. */
function gloss(x: PlanItem) {
  if (x.type === 'test' || x.type === 'review') return kindName(x);
  const more = x.en.replace(/^(Verbs|Useful phrases|Reading|Listening)(:\s*| practice$)/, '');
  return more && !x.de.includes(more) ? `${kindName(x)} · ${more}` : kindName(x);
}

interface RowProps {
  item: PlanItem;
  done: boolean;
  fixed: boolean;            // finished in the app: the tick stays
  next?: boolean;            // the item to go on with
  date?: string;
  onTick: (id: string, on: boolean) => void;
}
/** One step of the plan: tick, name, time, and the way into it */
export function ItemRow({ item, done, fixed, next, date, onTick }: RowProps) {
  const Icon = item.type === 'test' ? ClipboardCheck : SKILL_ICON[item.skill];
  return (
    <li className={`${s.item}${done ? ` ${s.done}` : ''}${next ? ` ${s.next}` : ''}`}>
      <button type="button" className={s.tick} role="checkbox" aria-checked={done} disabled={fixed} onClick={() => onTick(item.id, !done)}
        aria-label={`Done: ${item.de}`} title={fixed ? 'Finished' : done ? 'Mark as open again' : 'Mark as done'}>
        {done && <Check size={14} strokeWidth={3.2} aria-hidden="true" />}
      </button>
      <Link href={item.href} className={s.go}>
        <span className={s.icon}><Icon size={18} aria-hidden="true" /></span>
        <span className={s.name}>
          <b lang="de">{item.de}</b>
          <small>{gloss(item)}</small>
        </span>
        <span className={s.when}>{date && <em>{dateText(date)}</em>}{hours(item.min)}</span>
        {next ? <span className={s.start}>Start</span> : <ChevronRight className={s.chev} size={18} aria-hidden="true" />}
      </Link>
    </li>
  );
}
