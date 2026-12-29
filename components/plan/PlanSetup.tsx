'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown, Minus, Plus, Trash2 } from 'lucide-react';
import { useGame } from '@/context/GamificationContext';
import { addDays, daysBetween, todayKey } from '@/lib/gamification';
import { PATH_LEVELS, nextLevel, startLevel } from '@/lib/path';
import {
  SKILLS, SKILL_NAME, WEEKDAYS, dateText, finished, hours, levelsOf, makeDays, minutesFor, planChapters, plural, sumMin,
  type Content, type Depth, type SkillId, type StudyPlan,
} from '@/lib/plan';
import { LEVEL_NAME, LevelTag, SKILL_ICON, levelColor } from './parts';
import { useResults } from './usePlan';
import s from './plan.module.css';

/* The learner's choices: levels, chapters, skills and days. Beside them, what they add up to. */

const SKILL_TEXT: Record<SkillId, string> = {
  words: 'New words with pictures and voices, and a quiz on them',
  grammar: 'Rules, explanation videos and exercises',
  verbs: 'Verb forms in the tenses of the level',
  phrases: 'Ready-made sentences for everyday talk and the exam',
  reading: 'Texts and stories with questions',
  listening: 'Recordings with questions',
  speaking: 'Role plays, speaking tasks, letters and messages',
  exam: 'Listening exams, and the model exams at B1',
};
const all = (d: Depth) => Object.fromEntries(SKILLS.map(x => [x, d])) as Record<SkillId, Depth>;
const FOCUS: { name: string; text: string; skills: Record<SkillId, Depth> }[] = [
  { name: 'Complete course', text: 'Every lesson of the level', skills: all(1) },
  { name: 'Course and practice', text: 'Every lesson, with extra practice', skills: { ...all(2), exam: 1 } },
  { name: 'Exam skills', text: 'More reading, listening, speaking and writing', skills: { ...all(1), phrases: 2, reading: 2, listening: 2, speaking: 2 } },
  { name: 'Words and grammar', text: 'Vocabulary, grammar and verbs only', skills: { ...all(0), words: 2, grammar: 2, verbs: 2 } },
];
const DEPTHS: [Depth, string][] = [[0, 'Off'], [1, 'Lessons'], [2, 'Lessons + practice']];
const PACES = [15, 30, 45, 60, 90];
const STEP = 5, MOST = 240;
const DAY_CHOICES = [0, 10, 15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240];

const isDate = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d);

/** plan: the one that is there already. next: it is finished, and a new one for the next level begins with its days and skills */
export function PlanSetup({ content, plan: current, next, onDone }: { content: Content; plan: StudyPlan | null; next: boolean; onDone: () => void }) {
  const plan = next ? null : current;
  const { state, changePlan } = useGame();
  const results = useResults();
  const today = todayKey();
  const [d, setD] = useState<StudyPlan>(() => {
    if (plan) return { ...plan, skills: { ...all(1), ...plan.skills }, start: plan.start > today ? plan.start : today };
    if (current) {
      const from = nextLevel(current.to) ?? current.to;
      return { ...current, from, to: from, skip: [], start: today, begun: today, goal: '', before: [], ticks: [] };
    }
    const from = state.cefr && PATH_LEVELS.includes(state.cefr) && !Object.keys(state.path).length ? state.cefr : startLevel(state.path);
    return { from, to: from, skip: [], skills: all(1), mins: [30, 30, 30, 30, 30, 0, 0], start: today, begun: today, goal: '', before: [], ticks: [] };
  });
  const [base, setBase] = useState(() => d.mins.find(m => m > 0) ?? 30);
  const [perDay, setPerDay] = useState(() => new Set(d.mins.filter(m => m > 0)).size > 1);
  const [openLevel, setOpenLevel] = useState('');
  const [removing, setRemoving] = useState(false);
  const set = (change: Partial<StudyPlan>) => setD(prev => ({ ...prev, ...change }));

  const levels = levelsOf(d);
  const skip = useMemo(() => new Set(d.skip), [d.skip]);

  /* What the choices add up to */
  const chapters = useMemo(() => planChapters({ from: d.from, to: d.to, skip: d.skip, skills: d.skills }, content.roads, content.info), [d.from, d.to, d.skip, d.skills, content]);
  const items = useMemo(() => chapters.flatMap(c => c.items), [chapters]);
  const done = useMemo(() => { const out = finished(items, content, results); d.ticks.forEach(id => out.add(id)); return out; }, [items, content, results, d.ticks]);
  const open = useMemo(() => items.filter(x => !done.has(x.id)), [items, done]);
  const days = useMemo(() => makeDays(open, d.mins, d.start), [open, d.mins, d.start]);
  const end = days[days.length - 1]?.date ?? '';
  const levelEnds = levels.map(level => {
    const last = days.findLast(day => day.items.some(x => x.level === level));
    return { level, date: last?.date ?? '' };
  });
  const perWeek = d.mins.reduce((n, m) => n + m, 0);
  const studyDays = d.mins.map(m => m > 0);
  const needed = useMemo(() => (d.goal && studyDays.some(Boolean) && open.length ? minutesFor(open, d.mins.map(m => m > 0), d.start, d.goal) : null), [d.goal, d.mins, d.start, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const minutesOf = (skill: SkillId) => sumMin(open.filter(x => x.skill === skill));
  const whole = days.reduce((n, day) => n + day.items.length, 0) === open.length;
  const ready = open.length > 0 && days.length > 0 && whole;

  const setFrom = (from: string) => set({ from, to: PATH_LEVELS.indexOf(d.to) < PATH_LEVELS.indexOf(from) || d.to === d.from ? from : d.to });
  const setMinutes = (m: number) => { const v = Math.max(STEP, Math.min(MOST, m)); setBase(v); set({ mins: d.mins.map(x => (x > 0 ? v : 0)) }); };
  const toggleChapter = (id: string) => set({ skip: skip.has(id) ? d.skip.filter(x => x !== id) : [...d.skip, id] });
  /** Leaves out the chapters of the level before this one, and takes in the rest */
  const startAt = (level: string, index: number) => {
    const ids = content.roads[level].chapters.map(c => c.id);
    set({ skip: [...d.skip.filter(x => !ids.includes(x)), ...ids.slice(0, index)] });
  };

  const save = () => {
    const mine = new Set(items.map(x => x.id));
    // Work that is done takes no days in the calendar
    changePlan(() => ({ ...d, begun: plan ? plan.begun : d.start, before: [...done].filter(id => mine.has(id)) }));
    onDone();
  };

  const why = !perWeek ? 'Choose at least one study day.' : !open.length ? (items.length ? 'You have already finished everything in this selection.' : 'Nothing is selected yet. Choose at least one chapter and one skill.')
    : !whole ? 'This would take more than ten years. Please choose more time.' : '';

  return (
    <div className={s.wrap}>
      <header className={s.intro}>
        <h2>{plan ? 'Change your study plan' : 'Create your study plan'}</h2>
        <p>{plan ? 'What you have already done stays done. The open lessons are planned again from the day you choose.' : 'Choose where you start, what you want to learn and when you have time. You get a clear schedule with real lessons for every study day.'}</p>
      </header>
      <div className={s.columns}>
        <div className={s.main}>
          <Section no={1} title="Your level" text="Where do you start, and how far do you want to go?">
            <div className={s.levels} role="radiogroup" aria-label="Starting level">
              {PATH_LEVELS.map(level => {
                const info = content.info[level];
                return (
                  <button key={level} type="button" role="radio" aria-checked={d.from === level} style={levelColor(level)} onClick={() => setFrom(level)}>
                    <b>{level}</b><span>{LEVEL_NAME[level]}</span>
                    <small>{info.chapters} chapters</small><small>{info.words.toLocaleString('en-GB')} words</small><small>about {hours(info.min)}</small>
                  </button>
                );
              })}
            </div>
            <div className={s.field}>
              <span id="plan-to">Study up to the end of</span>
              <div className={s.seg} role="radiogroup" aria-labelledby="plan-to">
                {PATH_LEVELS.slice(PATH_LEVELS.indexOf(d.from)).map(level => <button key={level} type="button" role="radio" aria-checked={d.to === level} onClick={() => set({ to: level })}>{level}</button>)}
              </div>
            </div>
          </Section>

          <Section no={2} title="Your chapters" text="Every chapter is included. Take out the ones you already know.">
            <div className={s.pickers}>
              {levels.map(level => {
                const list = content.roads[level].chapters;
                const inPlan = list.filter(c => !skip.has(c.id)).length;
                const first = list.findIndex(c => !skip.has(c.id));
                const straight = first >= 0 && list.every((c, i) => skip.has(c.id) === i < first);
                const shown = openLevel === level;
                return (
                  <div key={level} className={s.picker} style={levelColor(level)}>
                    <div className={s.pickerHead}>
                      <LevelTag level={level} />
                      <label>Start at
                        <select value={straight ? first : ''} onChange={e => startAt(level, Number(e.target.value))}>
                          {!straight && <option value="" disabled>{inPlan ? 'Own selection' : 'Nothing selected'}</option>}
                          {list.map((c, i) => <option key={c.id} value={i}>{i + 1}. {c.title.de}</option>)}
                        </select>
                      </label>
                      <button type="button" className={s.link} aria-expanded={shown} onClick={() => setOpenLevel(shown ? '' : level)}>
                        {inPlan} of {list.length} chapters<ChevronDown size={16} aria-hidden="true" />
                      </button>
                    </div>
                    {shown && (
                      <>
                        <div className={s.pickerAll}>
                          <button type="button" className={s.link} onClick={() => startAt(level, 0)}>Select all</button>
                          <button type="button" className={s.link} onClick={() => startAt(level, list.length)}>Select none</button>
                        </div>
                        <ul>
                          {list.map((c, i) => {
                            const on = !skip.has(c.id);
                            const finishedHere = c.lessons.every(l => results.path[l.id] !== undefined);
                            return (
                              <li key={c.id}>
                                <button type="button" role="checkbox" aria-checked={on} onClick={() => toggleChapter(c.id)}>
                                  <i>{on && <Check size={13} strokeWidth={3.4} aria-hidden="true" />}</i>
                                  <span><b lang="de">{i + 1}. {c.title.de}</b><small>{c.title.en}{finishedHere && ' · finished'}</small></span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </Section>

          <Section no={3} title="Your focus" text="Start from one of these, then adjust each skill.">
            <div className={s.focus} role="radiogroup" aria-label="Focus">
              {FOCUS.map(f => (
                <button key={f.name} type="button" role="radio" aria-checked={SKILLS.every(x => (d.skills[x] ?? 1) === f.skills[x])} onClick={() => set({ skills: f.skills })}><b>{f.name}</b><small>{f.text}</small></button>
              ))}
            </div>
            <ul className={s.skills}>
              {SKILLS.map(id => {
                const Icon = SKILL_ICON[id], depth = d.skills[id] ?? 1;
                const more = levels.some(l => Object.values(content.info[l].extra).some(list => list.some(x => x.skill === id)));
                return (
                  <li key={id} className={depth ? undefined : s.off}>
                    <span className={s.icon}><Icon size={18} aria-hidden="true" /></span>
                    <span className={s.skillName}><b>{SKILL_NAME[id]}</b><small>{SKILL_TEXT[id]}</small></span>
                    <em>{depth ? hours(minutesOf(id)) : ''}</em>
                    <div className={s.seg} role="radiogroup" aria-label={SKILL_NAME[id]}>
                      {DEPTHS.filter(([v]) => v < 2 || more).map(([v, name]) => (
                        <button key={v} type="button" role="radio" aria-checked={depth === v || (v === 1 && depth === 2 && !more)} onClick={() => set({ skills: { ...d.skills, [id]: v } })}>{id === 'exam' && v ? 'On' : name}</button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className={s.hint}>Revision and chapter tests are always part of the plan, so that you keep what you have learned.</p>
          </Section>

          <Section no={4} title="Your time" text="On which days do you study, and for how long?">
            <div className={s.weekdays}>
              {WEEKDAYS.map((name, i) => {
                const on = d.mins[i] > 0;
                return (
                  <div key={name}>
                    <button type="button" aria-pressed={on} aria-label={name} onClick={() => set({ mins: d.mins.map((m, k) => (k === i ? (on ? 0 : base) : m)) })}>
                      <b>{name.slice(0, 3)}</b><small>{on ? <>{d.mins[i]}<i> min</i></> : 'Free'}</small>
                    </button>
                    {perDay && (
                      <select aria-label={`Minutes on ${name}`} value={d.mins[i]} onChange={e => set({ mins: d.mins.map((m, k) => (k === i ? Number(e.target.value) : m)) })}>
                        {[...new Set([...DAY_CHOICES, d.mins[i]])].sort((a, b) => a - b).map(m => <option key={m} value={m}>{m ? `${m} min` : 'Free'}</option>)}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
            <div className={s.field}>
              <span>Minutes per study day</span>
              <div className={s.pace}>
                <div className={s.seg}>
                  {PACES.map(m => <button key={m} type="button" aria-pressed={!perDay && base === m} onClick={() => { setPerDay(false); setMinutes(m); }}>{m}</button>)}
                </div>
                <div className={s.stepper}>
                  <button type="button" onClick={() => { setPerDay(false); setMinutes(base - STEP); }} disabled={base <= STEP} aria-label="5 minutes less"><Minus size={16} /></button>
                  <output>{perDay ? 'Mixed' : `${base} min`}</output>
                  <button type="button" onClick={() => { setPerDay(false); setMinutes(base + STEP); }} disabled={base >= MOST} aria-label="5 minutes more"><Plus size={16} /></button>
                </div>
              </div>
            </div>
            {!perDay && <button type="button" className={s.link} onClick={() => setPerDay(true)}>Set a different time for each day</button>}
            <div className={s.dates}>
              <label><span>{plan ? 'Plan again from' : 'First day'}</span>
                <input type="date" value={d.start} min={today} max={addDays(today, 365)} onChange={e => { const v = e.target.value; if (isDate(v)) set({ start: v < today ? today : v }); }} />
              </label>
              <label><span>Target date, for example your exam <small>(optional)</small></span>
                <input type="date" value={d.goal} min={d.start} onChange={e => { const v = e.target.value; if (!v || isDate(v)) set({ goal: v }); }} />
              </label>
            </div>
            {d.goal && ready && (
              <div className={`${s.goal} ${end <= d.goal ? s.good : s.warn}`} role="status">
                <p>
                  {end <= d.goal
                    ? <>This works: you finish {daysBetween(end, d.goal) ? `${plural(daysBetween(end, d.goal), 'day')} before your target date` : 'exactly on your target date'}.</>
                    : needed ? <>To finish by {dateText(d.goal, 'long')} you need about <b>{needed} minutes</b> on each study day.</>
                      : <>That is too soon for this selection, even with four hours a day. Choose a later date, more study days or fewer chapters.</>}
                </p>
                {end > d.goal && needed && <button type="button" className={s.btn} onClick={() => { setPerDay(false); setMinutes(needed); }}>Use {needed} minutes</button>}
              </div>
            )}
          </Section>

          {plan && (
            <div className={s.remove}>
              {removing ? (
                <>
                  <p>Delete this plan? Your finished lessons and results stay.</p>
                  <button type="button" className={`${s.btn} ${s.danger}`} onClick={() => { changePlan(() => null); onDone(); }}>Delete plan</button>
                  <button type="button" className={s.btn} onClick={() => setRemoving(false)}>Keep it</button>
                </>
              ) : <button type="button" className={s.link} onClick={() => setRemoving(true)}><Trash2 size={15} aria-hidden="true" />Delete this plan</button>}
            </div>
          )}
        </div>

        <aside className={s.side}>
          <section className={`${s.card} ${s.sum}`} aria-live="polite">
            <h3>Your plan at a glance</h3>
            {ready ? (
              <>
                <p className={s.finish}><small>You finish on</small><b>{dateText(end, 'long')}</b><span>after {plural(Math.max(1, Math.ceil((daysBetween(d.start, end) + 1) / 7)), 'week')}</span></p>
                <dl>
                  <div><dt>Lessons</dt><dd>{open.filter(x => x.kind === 'lesson').length.toLocaleString('en-GB')}</dd></div>
                  {open.some(x => x.kind === 'extra') && <div><dt>Extra practice</dt><dd>{open.filter(x => x.kind === 'extra').length}</dd></div>}
                  {open.some(x => x.kind === 'exam') && <div><dt>Model exam modules</dt><dd>{open.filter(x => x.kind === 'exam').length}</dd></div>}
                  <div><dt>Study time</dt><dd>{hours(sumMin(open))}</dd></div>
                  <div><dt>Each week</dt><dd>{plural(studyDays.filter(Boolean).length, 'day')}, {hours(perWeek)}</dd></div>
                  {done.size > 0 && <div><dt>Already done</dt><dd>{plural(items.filter(x => done.has(x.id)).length, 'step')}</dd></div>}
                </dl>
                {levels.length > 1 && (
                  <ul className={s.ends}>{levelEnds.map(({ level, date }) => <li key={level}><LevelTag level={level} /><span>finished</span><b>{date ? dateText(date, 'long') : 'already'}</b></li>)}</ul>
                )}
              </>
            ) : <p className={s.why}>{why}</p>}
          </section>
          <div className={s.save}>
            <p>{ready ? <><small>You finish on</small><b>{dateText(end, 'year')}</b></> : <small>{why}</small>}</p>
            {current && <button type="button" className={s.btn} onClick={onDone}>Cancel</button>}
            <button type="button" className={`${s.btn} ${s.primary}`} onClick={save} disabled={!ready}>{plan ? 'Save plan' : 'Create my plan'}<ArrowRight size={17} aria-hidden="true" /></button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Section({ no, title, text, children }: { no: number; title: string; text: string; children: ReactNode }) {
  return (
    <section className={`${s.card} ${s.section}`}>
      <header><i aria-hidden="true">{no}</i><div><h3>{title}</h3><p>{text}</p></div></header>
      {children}
    </section>
  );
}
