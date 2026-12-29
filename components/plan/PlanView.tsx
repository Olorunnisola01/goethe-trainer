'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarCheck, CalendarClock, Check, ChevronDown, ChevronLeft, ChevronRight, Coffee, Flag, SlidersHorizontal, Trophy } from 'lucide-react';
import { useGame } from '@/context/GamificationContext';
import { addDays, daysBetween, todayKey } from '@/lib/gamification';
import { nextLevel } from '@/lib/path';
import {
  SKILLS, SKILL_NAME, WEEKDAYS, dateText, hours, levelsOf, mondayOf, overview, plural, reschedule, sumMin,
  type Content, type Overview, type PlanChapter, type PlanItem, type StudyPlan,
} from '@/lib/plan';
import { Bar, ChapterPicture, ItemRow, LevelTag, SKILL_ICON, chapterLabel, levelColor } from './parts';
import { useResults } from './usePlan';
import s from './plan.module.css';

export function PlanView({ plan, content, onChange, onNext }: { plan: StudyPlan; content: Content; onChange: () => void; onNext: () => void }) {
  const { changePlan } = useGame();
  const results = useResults();
  const today = todayKey();
  const o = useMemo(() => overview(plan, content, results, today), [plan, content, results, today]);
  const [tab, setTab] = useState<'schedule' | 'contents'>('schedule');

  const onTick = (id: string, on: boolean) => changePlan(p => p && { ...p, ticks: on ? [...p.ticks, id] : p.ticks.filter(x => x !== id) });
  // The open work moves into the coming days; if today's session is finished already, from tomorrow on
  const todays = o.days.find(d => d.date === today);
  const from = todays && todays.items.every(x => o.done.has(x.id)) ? addDays(today, 1) : today;
  const moved = useMemo(() => reschedule(plan, o.done, from), [plan, o.done, from]);

  return (
    <div className={s.wrap}>
      <Head plan={plan} o={o} today={today} onChange={onChange} />
      <div className={s.tabs} role="tablist" aria-label="Views of the plan">
        {([['schedule', 'Schedule'], ['contents', 'All topics']] as const).map(([id, name]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>
        ))}
      </div>
      {tab === 'contents' ? <Contents o={o} onTick={onTick} /> : (
        <div className={s.columns}>
          {o.next ? (
            <Schedule key={plan.start} plan={plan} o={o} today={today} onTick={onTick}
              movedEnd={o.late.length ? overview(moved, content, results, today).end : ''} onMove={() => changePlan(p => p && moved)} />
          ) : (
            <section className={`${s.card} ${s.finished}`}>
              <span><Trophy size={30} aria-hidden="true" /></span>
              <h3>You have finished your study plan. Congratulations!</h3>
              <p>{plural(o.items.length, 'step')} and {hours(sumMin(o.items))} of German are behind you.{nextLevel(plan.to) ? ` You are ready for ${nextLevel(plan.to)}.` : ' You can repeat any lesson under All topics.'}</p>
              {nextLevel(plan.to) && <button type="button" className={`${s.btn} ${s.primary}`} onClick={onNext}>Plan {nextLevel(plan.to)}<ArrowRight size={17} aria-hidden="true" /></button>}
            </section>
          )}
          <aside className={s.side}>
            <Skills o={o} />
            <Milestones plan={plan} o={o} today={today} />
          </aside>
        </div>
      )}
    </div>
  );
}

/* ── Where the learner stands ─────────────────────────────────────────────── */
function Head({ plan, o, today, onChange }: { plan: StudyPlan; o: Overview; today: string; onChange: () => void }) {
  const levels = levelsOf(plan);
  const all = sumMin(o.items), open = sumMin(o.items.filter(x => !o.done.has(x.id)));
  const share = all ? (all - open) / all : 1;
  const percent = open ? Math.min(99, Math.floor(share * 100)) : 100;
  const monday = mondayOf(today);
  const week = o.days.filter(d => d.date >= monday && d.date <= addDays(monday, 6));
  const weekDone = sumMin(week.flatMap(d => d.items).filter(x => o.done.has(x.id)));
  const weekAll = week.reduce((n, d) => n + d.min, 0);
  const active = plan.mins.filter(m => m > 0);
  const same = active.every(m => m === active[0]);
  const spare = plan.goal && o.end ? daysBetween(o.end, plan.goal) : 0;

  const status = !open ? { tone: s.good, Icon: Trophy, text: 'Finished' }
    : plan.start > today && !o.done.size ? { tone: s.calm, Icon: CalendarClock, text: `Starts on ${dateText(o.days[0]?.date ?? plan.start)}` }
      : o.late.length ? { tone: s.warn, Icon: CalendarClock, text: `${plural(o.late.length, 'step')} behind` }
        : o.ahead ? { tone: s.good, Icon: CalendarCheck, text: `${plural(o.ahead, 'step')} ahead` }
          : { tone: s.good, Icon: CalendarCheck, text: 'On track' };
  return (
    <section className={`${s.card} ${s.head}`}>
      <Ring percent={percent} />
      <div className={s.headText}>
        <div className={s.headLine}>
          <h2>{levels.length > 1 ? `Your plan from ${plan.from} to ${plan.to}` : `Your ${plan.from} plan`}</h2>
          <span className={`${s.pill} ${status.tone}`}><status.Icon size={14} aria-hidden="true" />{status.text}</span>
        </div>
        {!open ? <p>Everything in this plan is done.</p> : <p>
          {o.end ? <>Finish on <b>{dateText(o.end, 'long')}</b>. </> : null}
          {same ? `${active[0]} minutes on ${active.length === 7 ? 'every day' : plural(active.length, 'day') + ' a week'}` : `${plural(active.length, 'study day')} a week, ${hours(active.reduce((n, m) => n + m, 0))} in total`}.
          {plan.goal ? (spare >= 0 ? ` That is ${spare ? plural(spare, 'day') + ' before' : 'exactly on'} your target date, ${dateText(plan.goal)}.` : ` That is ${plural(-spare, 'day')} after your target date, ${dateText(plan.goal)}.`) : ''}
        </p>}
      </div>
      <button type="button" className={`${s.btn} ${s.edit}`} onClick={onChange} aria-label="Change plan" title="Change plan"><SlidersHorizontal size={16} aria-hidden="true" /><span>Change plan</span></button>
      <dl className={s.facts}>
        <div><dt>Steps done</dt><dd>{o.done.size.toLocaleString('en-GB')} <small>of {o.items.length.toLocaleString('en-GB')}</small></dd></div>
        <div><dt>Study time left</dt><dd>{hours(open)}</dd></div>
        <div><dt>This week</dt><dd>{weekAll ? <>{weekDone} <small>of {weekAll} min</small></> : 'Free'}</dd></div>
        <div><dt>Chapters finished</dt><dd>{o.chapters.filter(c => c.items.every(x => o.done.has(x.id))).length} <small>of {o.chapters.length}</small></dd></div>
      </dl>
    </section>
  );
}

function Ring({ percent }: { percent: number }) {
  const around = 2 * Math.PI * 42;
  return (
    <div className={s.ring} role="progressbar" aria-label="Plan finished" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="42" />
        {percent > 0 && <circle className={s.ringOn} cx="50" cy="50" r="42" strokeDasharray={`${(around * percent) / 100} ${around}`} />}
      </svg>
      <b>{percent}<small>%</small></b>
    </div>
  );
}

/* ── Week and day ─────────────────────────────────────────────────────────── */
interface ScheduleProps { plan: StudyPlan; o: Overview; today: string; onTick: (id: string, on: boolean) => void; movedEnd: string; onMove: () => void }
function Schedule({ plan, o, today, onTick, movedEnd, onMove }: ScheduleProps) {
  const start = o.days[0]?.date ?? today;
  const [day, setDay] = useState(today < start ? start : o.end && today > o.end ? o.end : today);
  const [showLate, setShowLate] = useState(false);
  const monday = mondayOf(day);
  const byDate = useMemo(() => new Map(o.days.map(d => [d.date, d])), [o.days]);
  const firstWeek = mondayOf(start), lastWeek = mondayOf(o.end || start);
  const weekNo = (d: string) => Math.max(1, Math.round(daysBetween(mondayOf(plan.begun), d) / 7) + 1);
  const chosen = byDate.get(day);
  const items = chosen?.items ?? [];
  const open = items.filter(x => !o.done.has(x.id));
  const following = o.days.find(d => d.date > day);
  const step = (n: number) => { const m = addDays(monday, n * 7); setDay(m === mondayOf(today) ? today : [0, 1, 2, 3, 4, 5, 6].map(k => addDays(m, k)).find(d => byDate.has(d)) ?? m); };

  return (
    <div className={s.main}>
      <section className={`${s.card} ${s.week}`}>
        <header>
          <h3>Week {weekNo(monday)} <small>of {weekNo(lastWeek)}</small></h3>
          <span>{dateText(monday)} to {dateText(addDays(monday, 6))}</span>
          {day !== today && today >= start && <button type="button" className={s.link} onClick={() => setDay(today)}>Today</button>}
          <button type="button" className={s.round} onClick={() => step(-1)} disabled={monday <= firstWeek} aria-label="Week before"><ChevronLeft size={18} /></button>
          <button type="button" className={s.round} onClick={() => step(1)} disabled={monday >= lastWeek} aria-label="Next week"><ChevronRight size={18} /></button>
        </header>
        <div className={s.days}>
          {WEEKDAYS.map((name, i) => {
            const date = addDays(monday, i), d = byDate.get(date);
            const left = d?.items.filter(x => !o.done.has(x.id)).length ?? 0;
            const state = !d ? s.free : !left ? s.full : date < today ? s.missed : '';
            return (
              <button key={name} type="button" className={`${s.day} ${state}${date === today ? ` ${s.today}` : ''}`} aria-pressed={date === day} onClick={() => setDay(date)}
                aria-label={`${name}, ${dateText(date)}: ${!d ? 'no study time' : !left ? 'finished' : `${d.min} minutes, ${left} open`}`}>
                <span>{name.slice(0, 3)}</span>
                <b>{Number(date.slice(8))}</b>
                <small>{!d ? 'Free' : !left ? <Check size={15} strokeWidth={3} /> : <>{d.min}<i> min</i></>}</small>
              </button>
            );
          })}
        </div>
      </section>

      {o.late.length > 0 && day === today && (
        <section className={`${s.card} ${s.late}`}>
          <div>
            <CalendarClock size={20} aria-hidden="true" />
            <p><b>{plural(o.late.length, 'step')} from earlier days {o.late.length === 1 ? 'is' : 'are'} still open ({hours(sumMin(o.late))}).</b> Work through them now, or move them into the coming days{movedEnd && movedEnd !== o.end ? `: you then finish on ${dateText(movedEnd, 'long')}` : ' without changing your finish date'}.</p>
          </div>
          <div className={s.row}>
            <button type="button" className={`${s.btn} ${s.primary}`} onClick={onMove}>Move into the coming days</button>
            <button type="button" className={s.btn} aria-expanded={showLate} onClick={() => setShowLate(v => !v)}>{showLate ? 'Hide the list' : 'Show the list'}</button>
          </div>
          {showLate && <Steps o={o} items={o.late} next={o.late[0]} onTick={onTick} dates />}
        </section>
      )}

      <section className={`${s.card} ${s.session}`}>
        <header>
          <div>
            <h3>{day === today && 'Today, '}{dateText(day, 'day')}</h3>
            <p>{!items.length ? 'No study time' : open.length ? <>{plural(items.length, 'step')}, about {hours(chosen!.min)}{open.length < items.length && ` · ${items.length - open.length} done`}</> : 'Everything done'}</p>
          </div>
          {open.length > 0 && <Link href={open[0].href} className={`${s.btn} ${s.primary}`}>{open.length < items.length ? 'Continue' : 'Start'}<ArrowRight size={17} aria-hidden="true" /></Link>}
        </header>
        {items.length > 0 && <Steps o={o} items={items} next={open[0]} onTick={onTick} />}
        {!open.length && (
          <div className={s.rest}>
            {items.length ? <CalendarCheck size={26} aria-hidden="true" /> : <Coffee size={26} aria-hidden="true" />}
            <p>
              <b>{items.length ? (day === today ? 'Well done, that is all for today.' : 'This session is finished.') : 'A day off. Rest helps you remember.'}</b>
              {following && <> The next session is on {dateText(following.date, 'day')}.</>}
            </p>
            {o.next && day === today && <Link href={o.next.href} className={s.btn}>Study ahead<ArrowRight size={16} aria-hidden="true" /></Link>}
          </div>
        )}
      </section>
      <p className={s.hint}>Lessons and exams you finish are ticked off for you. Tick extra practice yourself when you have done it.</p>
    </div>
  );
}

/** Items under the chapter they belong to */
function Steps({ o, items, next, onTick, dates }: { o: Overview; items: PlanItem[]; next?: PlanItem; onTick: (id: string, on: boolean) => void; dates?: boolean }) {
  const groups: { chapter: PlanChapter; items: PlanItem[] }[] = [];
  for (const x of items) {
    const last = groups[groups.length - 1];
    if (last?.chapter.id === x.chapter) last.items.push(x);
    else groups.push({ chapter: o.chapters.find(c => c.id === x.chapter)!, items: [x] });
  }
  return (
    <div className={s.groups}>
      {groups.map(({ chapter, items: list }) => (
        <div key={`${chapter.id}-${list[0].id}`}>
          <div className={s.chapterLine}>
            <ChapterPicture chapter={chapter} />
            <span><small>{chapterLabel(chapter)}</small><b lang="de">{chapter.de}</b><em>{chapter.en}</em></span>
          </div>
          <ul className={s.items}>
            {list.map(x => <ItemRow key={x.id} item={x} done={o.done.has(x.id)} fixed={o.auto.has(x.id)} next={x === next} date={dates ? o.dayOf.get(x.id) : undefined} onTick={onTick} />)}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* ── Beside the schedule ──────────────────────────────────────────────────── */
function Skills({ o }: { o: Overview }) {
  const rows = [...SKILLS, 'review' as const].map(id => ({ id, list: o.items.filter(x => x.skill === id) })).filter(r => r.list.length);
  return (
    <section className={`${s.card} ${s.box}`}>
      <h3>Your skills</h3>
      <ul className={s.skillBars}>
        {rows.map(({ id, list }) => {
          const Icon = SKILL_ICON[id], n = list.filter(x => o.done.has(x.id)).length;
          return <li key={id}><Icon size={17} aria-hidden="true" /><span>{SKILL_NAME[id]}</span><small>{n} of {list.length}</small><Bar value={n} of={list.length} label={SKILL_NAME[id]} /></li>;
        })}
      </ul>
    </section>
  );
}

function Milestones({ plan, o, today }: { plan: StudyPlan; o: Overview; today: string }) {
  const list = useMemo(() => {
    const out: { key: string; date: string; done: boolean; text: string; de?: string }[] = [];
    const add = (key: string, items: PlanItem[], text: string, de?: string, first?: boolean) => {
      const dates = items.map(x => o.dayOf.get(x.id) ?? '').filter(Boolean).sort();
      if (items.length) out.push({ key, date: (first ? dates[0] : dates[dates.length - 1]) ?? '', done: items.every(x => o.done.has(x.id)), text, de });
    };
    for (const level of levelsOf(plan)) {
      const mine = o.chapters.filter(c => c.level === level);
      const course = mine.filter(c => !c.id.startsWith('exam-'));
      if (course.length > 5) add(`${level}-half`, course.slice(0, Math.ceil(course.length / 2)).flatMap(c => c.items), `Half of ${level} finished`);
      mine.filter(c => c.id.startsWith('exam-')).forEach(c => add(c.id, c.items, `${level} model exam`, c.de, true));
      add(level, mine.flatMap(c => c.items), `${level} finished`);
    }
    if (plan.goal) out.push({ key: 'goal', date: plan.goal, done: plan.goal < today, text: 'Your target date' });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [plan, o, today]);
  return (
    <section className={`${s.card} ${s.box}`}>
      <h3>Milestones</h3>
      <ol className={s.miles}>
        {list.map(m => (
          <li key={m.key} className={m.done ? s.done : undefined}>
            <span>{m.done ? <Check size={13} strokeWidth={3.2} aria-label="Reached" /> : <Flag size={13} aria-hidden="true" />}</span>
            <b>{m.de ? <span lang="de">{m.de}</span> : m.text}</b>
            <small>{m.date ? dateText(m.date, 'long') : 'Done'}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ── All topics, chapter by chapter ───────────────────────────────────────── */
function Contents({ o, onTick }: { o: Overview; onTick: (id: string, on: boolean) => void }) {
  const [open, setOpen] = useState(() => new Set(o.next ? [o.next.chapter] : []));
  const toggle = (id: string) => setOpen(prev => { const n = new Set(prev); if (!n.delete(id)) n.add(id); return n; });
  const levels = [...new Set(o.chapters.map(c => c.level))];
  return (
    <div className={s.contents}>
      {levels.map(level => {
        const chapters = o.chapters.filter(c => c.level === level);
        const items = chapters.flatMap(c => c.items), n = items.filter(x => o.done.has(x.id)).length;
        return (
          <section key={level} style={levelColor(level)}>
            <header className={s.levelHead}><LevelTag level={level} /><Bar value={n} of={items.length} label={level} /><small>{n} of {plural(items.length, 'step')} done</small></header>
            <ul className={s.chapters}>
              {chapters.map(c => {
                const done = c.items.filter(x => o.done.has(x.id)).length;
                const dates = c.items.map(x => o.dayOf.get(x.id) ?? '').filter(Boolean).sort();
                const when = done === c.items.length || !dates.length ? '' : dates[0] === dates[dates.length - 1] ? dateText(dates[0]) : `${dateText(dates[0])} to ${dateText(dates[dates.length - 1])}`;
                const shown = open.has(c.id);
                return (
                  <li key={c.id} className={`${s.card} ${s.chapter}`}>
                    <button type="button" aria-expanded={shown} onClick={() => toggle(c.id)}>
                      <ChapterPicture chapter={c} />
                      <span className={s.chapterName}><small>{chapterLabel(c)}</small><b lang="de">{c.de}</b><em>{c.en}</em></span>
                      <span className={s.chapterInfo}>
                        <small>{when || (done === c.items.length ? 'Finished' : '')}</small>
                        <Bar value={done} of={c.items.length} label={c.de} />
                        <small>{done} of {c.items.length} · {hours(sumMin(c.items))}</small>
                      </span>
                      <ChevronDown className={s.chev} size={20} aria-hidden="true" />
                    </button>
                    {shown && <ul className={s.items}>{c.items.map(x => <ItemRow key={x.id} item={x} done={o.done.has(x.id)} fixed={o.auto.has(x.id)} next={x === o.next} date={o.done.has(x.id) ? undefined : o.dayOf.get(x.id)} onTick={onTick} />)}</ul>}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
