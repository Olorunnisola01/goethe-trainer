/* ──────────────────────────────────────────────────────────────────────────
   The study plan ("Lernplan"): the lessons of the learning path, and extra
   practice, on the days the learner has time. Plain logic without React; the
   screens are in components/plan.

   A plan only stores the learner's choices. The calendar is worked out from
   them each time, always with the same result, so it stands still from day to
   day. What is finished before a (re)start is in `before` and takes no days.

   Lessons finished on the learning path are done here too; everything else is
   ticked by the learner.
   ────────────────────────────────────────────────────────────────────────── */

import { EXAMS, MODULES, MODULE_INFO, examHref } from '@/lib/exam';
import { addDays, todayKey } from '@/lib/gamification';
import { PATH_LEVELS, isDone, lessonHref, settled, type PathProgress } from '@/lib/path';
import type { LessonType, PathInfo } from '@/lib/path/types';

export const SKILLS = ['words', 'grammar', 'verbs', 'phrases', 'reading', 'listening', 'speaking', 'exam'] as const;
export type SkillId = (typeof SKILLS)[number];
/** 0 = leave out, 1 = the lessons, 2 = lessons and extra practice */
export type Depth = 0 | 1 | 2;

export interface StudyPlan {
  from: string;                               // first and last level
  to: string;
  skip: string[];                             // chapters the learner leaves out
  skills: Partial<Record<SkillId, Depth>>;    // no entry: 1
  mins: number[];                             // minutes per weekday, Monday first; 0 = free
  start: string;                              // first day of the calendar (YYYY-MM-DD)
  begun: string;                              // first day of the plan; `start` moves when it is rescheduled
  goal: string;                               // the learner wants to be ready by this day; '' = no such day
  before: string[];                           // done before `start`
  ticks: string[];                            // ticked by hand
}

/* ── What a level offers besides the learning path (lib/plan/data.json) ───── */
export interface Extra { id: string; skill: SkillId; de: string; en: string; min: number; href: string; after?: string }
export interface LevelInfo { chapters: number; lessons: number; words: number; min: number; extra: Record<string, Extra[]> }

export interface PlanItem {
  id: string;
  kind: 'lesson' | 'extra' | 'exam';
  skill: SkillId | 'review';                  // review: revision and chapter tests, always in
  type?: LessonType;
  level: string;
  chapter: string;                            // chapter id; the model exams have their own
  de: string;
  en: string;
  min: number;
  href: string;
  img?: string;
}
export interface PlanChapter { id: string; no: number; level: string; de: string; en: string; img?: string; items: PlanItem[] }
export interface PlanDay { date: string; min: number; items: PlanItem[] }

export const levelsOf = (plan: Pick<StudyPlan, 'from' | 'to'>) => PATH_LEVELS.slice(PATH_LEVELS.indexOf(plan.from), PATH_LEVELS.indexOf(plan.to) + 1);
export const skillOf = (type: LessonType): SkillId | 'review' => (type === 'review' || type === 'test' ? 'review' : type);
const depthOf = (plan: Pick<StudyPlan, 'skills'>, skill: SkillId | 'review'): Depth => (skill === 'review' ? 1 : plan.skills[skill] ?? 1);

type Choice = Pick<StudyPlan, 'from' | 'to' | 'skip' | 'skills'>;

/** Everything the plan contains, chapter by chapter in the order of the course */
export function planChapters(plan: Choice, roads: Record<string, PathInfo>, info: Record<string, LevelInfo>): PlanChapter[] {
  const out: PlanChapter[] = [];
  const skip = new Set(plan.skip);
  for (const level of levelsOf(plan)) {
    const road = roads[level];
    const mine: PlanChapter[] = [];
    road.chapters.forEach((ch, i) => {
      if (skip.has(ch.id)) return;
      const extra = (info[level].extra[ch.id] ?? []).filter(x => depthOf(plan, x.skill) === 2);
      const asItem = (x: Extra): PlanItem => ({ id: x.id, kind: 'extra', skill: x.skill, level, chapter: ch.id, de: x.de, en: x.en, min: x.min, href: `${x.href}&plan=${x.id}` });
      const lessons = ch.lessons.filter(l => depthOf(plan, skillOf(l.type)) > 0);
      const here = new Set(lessons.map(l => l.id));
      // Practice without a lesson before it comes just before the chapter test
      const loose = extra.filter(x => !x.after || !here.has(x.after));
      const items: PlanItem[] = [];
      for (const l of lessons) {
        if (l.type === 'test') items.push(...loose.map(asItem));
        items.push({ id: l.id, kind: 'lesson', skill: skillOf(l.type), type: l.type, level, chapter: ch.id, de: l.title.de, en: l.title.en, min: l.min, href: `${lessonHref(l.id)}&plan=1`, img: l.img });
        items.push(...extra.filter(x => x.after === l.id).map(asItem));
      }
      // Only revision left: nothing in this chapter is about what the learner chose
      if (items.every(x => x.skill === 'review')) return;
      mine.push({ id: ch.id, no: i + 1, level, de: ch.title.de, en: ch.title.en, img: ch.lessons.find(l => l.img)?.img, items });
    });
    // Model exams as milestones: after two thirds of the level, near its end and at the end
    const exams = depthOf(plan, 'exam') ? EXAMS.filter(x => x.id.startsWith(`${level.toLowerCase()}-`)) : [];
    const at = (k: number) => (mine.length < 6 ? mine.length : Math.round(mine.length * (2 / 3 + (k + 1 === exams.length ? 1 / 3 : k / 6))));
    mine.forEach((ch, i) => { out.push(ch); exams.forEach((x, k) => { if (at(k) === i + 1) out.push(examChapter(x, level)); }); });
    if (!mine.length) exams.forEach(x => out.push(examChapter(x, level)));
  }
  return out;
}

function examChapter(x: (typeof EXAMS)[number], level: string): PlanChapter {
  const id = `exam-${x.id}`;
  return {
    id, no: x.no, level, de: `Modellprüfung ${x.no}`, en: `A complete ${level} exam`,
    items: MODULES.map(m => ({
      id: `${id}-${m}`, kind: 'exam', skill: 'exam', level, chapter: id, min: MODULE_INFO[m].min, href: `${examHref(x.id, m)}&plan=1`,
      de: `Modellprüfung ${x.no}: ${MODULE_INFO[m].de}`, en: 'Exam module, with the clock running',
    })),
  };
}

/* ── The calendar ─────────────────────────────────────────────────────────── */
/** Monday = 0 */
export const weekdayOf = (date: string) => (new Date(`${date}T00:00:00`).getDay() + 6) % 7;
export const mondayOf = (date: string) => addDays(date, -weekdayOf(date));
/** Longest calendar: ten years. A plan that needs more is cut off, which the setup reports. */
const MAX_DAYS = 3660;

/**
 * Fills the learner's days in the order of the course. A day takes the next lesson while at
 * least half of it still fits, so the days come out close to the chosen time on average.
 */
export function makeDays(items: PlanItem[], mins: number[], start: string): PlanDay[] {
  if (!mins.some(m => m > 0)) return [];
  const days: PlanDay[] = [];
  const first = weekdayOf(start);
  let i = 0;
  for (let n = 0; i < items.length && n < MAX_DAYS; n++) {
    const time = mins[(first + n) % 7];
    if (!time) continue;
    const day: PlanDay = { date: addDays(start, n), min: 0, items: [] };
    while (i < items.length && (!day.items.length || day.min + items[i].min / 2 <= time)) {
      day.min += items[i].min;
      day.items.push(items[i++]);
    }
    days.push(day);
  }
  return days;
}

/** The shortest time per study day (in steps of 5 minutes) that reaches the date; null when 4 hours are not enough */
export function minutesFor(items: PlanItem[], weekdays: boolean[], start: string, until: string): number | null {
  const fits = (m: number) => {
    const days = makeDays(items, weekdays.map(on => (on ? m : 0)), start);
    return !items.length || (days.length > 0 && days[days.length - 1].date <= until);
  };
  let low = 1, high = 48;                     // in steps of 5 minutes
  if (!fits(high * 5)) return null;
  while (low < high) { const mid = (low + high) >> 1; if (fits(mid * 5)) high = mid; else low = mid + 1; }
  return low * 5;
}

/* ── Done or not ──────────────────────────────────────────────────────────── */
/** Everything the plan is worked out from, besides the learner's choices */
export interface Content { roads: Record<string, PathInfo>; info: Record<string, LevelInfo> }
export interface Results { path: PathProgress; exams: Record<string, { best?: number }> }

/** Items the learner finished in the app: lessons of the path, and model exams that were taken */
export function finished(items: PlanItem[], { roads }: Content, { path, exams }: Results): Set<string> {
  const progress: Record<string, PathProgress> = {};
  return new Set(items.filter(x => (x.kind === 'lesson' ? isDone(progress[x.level] ??= settled(roads[x.level], path), x.id)
    : x.kind === 'exam' && exams[x.id.replace(/^exam-(.+)-(\w+)$/, '$1/$2')]?.best !== undefined)).map(x => x.id));
}

export interface Overview {
  chapters: PlanChapter[];
  items: PlanItem[];
  auto: Set<string>;               // finished in the app: ticked, and not to be unticked
  done: Set<string>;               // those and the ones ticked by hand
  days: PlanDay[];
  dayOf: Map<string, string>;      // item → its day; none: done before the calendar begins
  end: string;                     // last day; '' when nothing is left to plan
  late: PlanItem[];                // still open from earlier days
  ahead: number;                   // done before their day has come
  next: PlanItem | null;           // the first open item
}

/** The whole plan as it stands today */
export function overview(plan: StudyPlan, content: Content, results: Results, today = todayKey()): Overview {
  const chapters = planChapters(plan, content.roads, content.info);
  const items = chapters.flatMap(c => c.items);
  const auto = finished(items, content, results);
  const ticks = new Set(plan.ticks);
  const done = new Set(items.filter(x => auto.has(x.id) || ticks.has(x.id)).map(x => x.id));
  const before = new Set(plan.before);
  const days = makeDays(items.filter(x => !before.has(x.id)), plan.mins, plan.start);
  const past = days.filter(d => d.date < today), coming = days.filter(d => d.date > today);
  return {
    chapters, items, auto, done, days,
    dayOf: new Map(days.flatMap(d => d.items.map(x => [x.id, d.date] as const))),
    end: days[days.length - 1]?.date ?? '',
    late: past.flatMap(d => d.items).filter(x => !done.has(x.id)),
    ahead: coming.flatMap(d => d.items).filter(x => done.has(x.id)).length,
    next: items.find(x => !done.has(x.id)) ?? null,
  };
}

/** What comes after this item today, open work from earlier days included; null when everything is done */
export function nextToday(o: Overview, after: string, today = todayKey()): PlanItem | null {
  const open = new Set([...o.late, ...(o.days.find(d => d.date === today)?.items ?? [])].filter(x => !o.done.has(x.id)));
  const from = o.items.findIndex(x => x.id === after);
  return o.items.find((x, i) => i > from && open.has(x)) ?? o.items.find(x => open.has(x)) ?? null;
}

/** The plan goes on from `day` with everything that is not done yet */
export const reschedule = (plan: StudyPlan, done: Set<string>, day = todayKey()): StudyPlan => ({ ...plan, start: day, before: [...done] });
export const sumMin = (items: PlanItem[]) => items.reduce((n, x) => n + x.min, 0);

/** Is this lesson of the learning path part of the plan? Then it opens out of turn, too. */
export function planHas(plan: StudyPlan | null, level: string, chapterId: string, type: LessonType): boolean {
  return !!plan && levelsOf(plan).includes(level) && !plan.skip.includes(chapterId) && depthOf(plan, skillOf(type)) > 0;
}

/* ── Kept on the device and with the account ──────────────────────────────── */
export interface KeptPlan { plan: StudyPlan | null; planAt: number }   // planAt: when it was last changed, 0 = never

/** The plan that was changed last. What was ticked in the other copy of the same plan stays ticked. */
export function mergePlan(a: KeptPlan, b: KeptPlan): KeptPlan {
  const [last, other] = (b.planAt || 0) > (a.planAt || 0) ? [b, a] : [a, b];
  const { plan, planAt } = last;
  if (!plan || !other.plan || other.plan.begun !== plan.begun || other.plan.from !== plan.from) return { plan: plan ?? null, planAt: planAt || 0 };
  return { plan: { ...plan, ticks: [...new Set([...plan.ticks, ...other.plan.ticks])] }, planAt };
}

/* Like the learning path, the plan goes on when the learner signs out: the device keeps
   a copy and remembers whose it is. */
const DEVICE = 'dlplan_device';
interface DevicePlan extends KeptPlan { uid: string }
function readDevice(): DevicePlan | null {
  try {
    const d = JSON.parse(localStorage.getItem(DEVICE) || 'null') as DevicePlan | null;
    return d && typeof d.uid === 'string' ? d : null;
  } catch { return null; }
}
export function loadPlan(uid: string, own: KeptPlan): KeptPlan {
  const d = readDevice();
  if (uid === 'guest') return { plan: d?.plan ?? null, planAt: d?.planAt ?? 0 };
  return d && (d.uid === uid || d.uid === 'guest') ? mergePlan(own, d) : mergePlan(own, { plan: null, planAt: 0 });
}
export function savePlan(uid: string, { plan, planAt }: KeptPlan) {
  const owner = uid === 'guest' ? readDevice()?.uid ?? 'guest' : uid;
  try { localStorage.setItem(DEVICE, JSON.stringify({ uid: owner, plan, planAt })); } catch { /* storage full or blocked */ }
}

/* ── Words for numbers and dates; the plan speaks English in every language of the site ── */
export function hours(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return h >= 10 || !m ? `${Math.round(min / 60)} h` : `${h} h ${m} min`;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
const formats = new Map<string, Intl.DateTimeFormat>();
export function dateText(date: string, style: 'day' | 'short' | 'year' | 'long' = 'short'): string {
  const options: Record<typeof style, Intl.DateTimeFormatOptions> = {
    day: { weekday: 'long', day: 'numeric', month: 'long' }, short: { day: 'numeric', month: 'short' }, year: { day: 'numeric', month: 'short', year: 'numeric' }, long: { day: 'numeric', month: 'long', year: 'numeric' },
  };
  if (!formats.has(style)) formats.set(style, new Intl.DateTimeFormat('en-GB', options[style]));
  return formats.get(style)!.format(new Date(`${date}T00:00:00`));
}
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const SKILL_NAME: Record<SkillId | 'review', string> = {
  words: 'Vocabulary', grammar: 'Grammar', verbs: 'Verbs', phrases: 'Useful phrases', reading: 'Reading',
  listening: 'Listening', speaking: 'Speaking and writing', exam: 'Exam practice', review: 'Revision and tests',
};
