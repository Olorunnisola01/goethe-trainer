'use client';

import { useMemo, useRef, useState } from 'react';
import { VocabCard } from '@/components/vocab/VocabCard';
import { GrammarBody } from '@/components/grammar/GrammarBody';
import { PrefixFilmsLink } from '@/components/grammar/PrefixFilmsLink';
import { withoutLevels } from '@/lib/grammarLevels';
import { useGame } from '@/context/GamificationContext';
import { useT } from '@/context/LanguageContext';
import { topWeakWords } from '@/lib/gamification';
import { lessonVideoOf } from '@/lib/lessonVideos';
import { useDialogue } from '@/lib/useDialogue';
import { grammarQuiz, phraseQuiz, reviewQuiz, shuffle, textQuiz, wordQuiz, type QuizItem } from '@/lib/path/quiz';
import type { ChapterContent, Dialogue, Line, PathWord, Step, Story, Turn, VerbCardData, WritingTask } from '@/lib/path/types';
import { Frame, Next, PlayButton, useAutoPlay, useReader } from './Frame';
import { QuizRunner, type QuizResult } from './QuizRunner';

type Of<K extends Step['k']> = Extract<Step, { k: K }>;

export interface StepProps {
  step: Step;
  content: ChapterContent;
  onProgress: (share: number) => void;
  onDone: (r?: QuizResult) => void;
}

export function StepView({ step, content, onProgress, onDone }: StepProps) {
  const p = { onProgress, onDone };
  switch (step.k) {
    case 'words':   return <Words list={step.w.map(w => content.words[w])} {...p} />;
    case 'phrases': return <Words list={step.set.phrases.map(x => ({ w: x.de, t: x.en, de: '', en: '' }))} phrases {...p} />;
    case 'verbs':   return <Verbs list={step.verbs} {...p} />;
    case 'grammar': return <Grammar step={step} {...p} />;
    case 'dialog':  return <Dialog d={step.d} {...p} />;
    case 'role':    return <Role d={step.d} {...p} />;
    case 'story':   return <StoryStep s={step.s} listen={!!step.listen} {...p} />;
    case 'write':   return <Write x={step.x} again={!!step.again} {...p} />;
    case 'speak':   return <Speak step={step} {...p} />;
    default:        return <Quiz step={step} content={content} {...p} />;
  }
}
type P = Pick<StepProps, 'onProgress' | 'onDone'>;

/* ── Quizzes ────────────────────────────────────────────────────────────── */
function Quiz({ step, content, onProgress, onDone }: P & { step: Of<'wquiz' | 'pquiz' | 'quiz' | 'review' | 'read' | 'listen'>; content: ChapterContent }) {
  const { state } = useGame();
  const { t } = useT();
  const [items] = useState(() => {
    switch (step.k) {
      case 'wquiz':  return wordQuiz(step.w.map(w => content.words[w]), Object.values(content.words));
      case 'pquiz':  return phraseQuiz(step.set);
      case 'quiz':   return grammarQuiz(step.qs, step.ord);
      case 'review': return reviewQuiz(step, content.words, topWeakWords(state, 6));
      case 'read':   return textQuiz([step.qs], 'read');
      case 'listen': return textQuiz(step.items.map(i => i.qs), 'listen');
    }
  });
  const above = step.k === 'read' ? () => (
    <section className="lp-card">
      <p className="lp-eyebrow">📖 {t('path.readText')}</p>
      <h3 className="lp-h3">{step.title}</h3>
      <p className="lp-text">{step.text}</p>
    </section>
  ) : undefined;
  if (step.k === 'listen') return <Listening step={step} items={items} onProgress={onProgress} onDone={onDone} />;
  return <QuizRunner items={items} repeat={!(step.k === 'review' && step.test)} above={above} onProgress={onProgress} onDone={onDone} />;
}

/** Questions about recordings. The player lives here, not in the question: a longer recording
    goes on, and its plays keep counting, while its questions follow one another. */
function Listening({ step, items, onProgress, onDone }: P & { step: Of<'listen'>; items: QuizItem[] }) {
  const { at, play, stop } = useReader();
  const [used, setUsed] = useState<Record<number, number>>({});
  const current = useRef(-1);     // the recording these questions are about, once it was started
  const start = (part: number) => {
    current.current = part;
    setUsed(u => ({ ...u, [part]: (u[part] ?? 0) + 1 }));
    play(step.items[part].turns);
  };
  return (
    <QuizRunner items={items} repeat={!step.plays} onLeave={() => { current.current = -1; stop(); }} onProgress={onProgress} onDone={onDone}
      above={(part, answered) => (
        <Recording key={part} title={step.title} turns={step.items[part].turns} plays={step.plays} open={answered}
          at={at} used={used[part] ?? 0} onStart={() => start(part)} onAuto={() => { if (current.current !== part) start(part); }} stop={stop} />
      )} />
  );
}

/** One recording; the words appear once all its questions are answered */
function Recording({ title, turns, plays, open, at, used, onStart, onAuto, stop }: {
  title: string; turns: Turn[]; plays?: number; open: boolean; at: number; used: number; onStart: () => void; onAuto: () => void; stop: () => void;
}) {
  const { t } = useT();
  const left = plays ? plays - used : 1;
  const start = () => { if (left > 0 || open) onStart(); };
  useAutoPlay(onAuto);
  return (
    <section className="lp-card center">
      <p className="lp-eyebrow">🎧 {title}</p>
      <PlayButton playing={at >= 0} onPlay={start} onStop={stop} label={used ? t('path.playAgain') : t('path.play')} />
      {!!plays && !open && <p className="lp-sub">{t('path.playsLeft', { n: Math.max(0, left) })}</p>}
      {open && <div className="lp-script">{turns.map((x, i) => <p key={i} className={at === i ? 'on' : ''}>{x.who && <b>{x.who}: </b>}{x.de}</p>)}</div>}
    </section>
  );
}

/* ── Word and phrase cards, one at a time ───────────────────────────────── */
function Words({ list, phrases, onProgress, onDone }: P & { list: PathWord[]; phrases?: boolean }) {
  const [i, setI] = useState(0);
  const { t } = useT();
  const go = (n: number) => { onProgress(n / list.length); if (n < list.length) setI(n); else onDone(); };
  return (
    <Frame foot={<Next onNext={() => go(i + 1)} onBack={i > 0 ? () => go(i - 1) : undefined} />}>
      <p className="lp-task">{phrases ? t('path.task.phrases') : t('path.task.learn')} <span className="lp-count">{i + 1} / {list.length}</span></p>
      {phrases ? <PhraseCard key={i} entry={list[i]} /> : <WordCard key={i} entry={list[i]} />}
    </Frame>
  );
}
function WordCard({ entry }: { entry: PathWord }) {
  const { play } = useReader();
  useAutoPlay(() => { play([{ de: entry.w }]); });
  return <div className="lp-word"><VocabCard entry={entry} /></div>;
}

function PhraseCard({ entry }: { entry: PathWord }) {
  const { t } = useT();
  const { at, play, stop } = useReader();
  const start = () => { play([{ de: entry.w }]); };
  useAutoPlay(start);
  return (
    <section className="lp-card center lp-phrase">
      <h2 className="lp-q" lang="de">{entry.w}</h2>
      <p className="lp-lead">{entry.t}</p>
      <PlayButton playing={at >= 0} onPlay={start} onStop={stop} label={t('path.playAgain')} />
    </section>
  );
}

/* ── Verb tables ────────────────────────────────────────────────────────── */
const PERSONS = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie/Sie'];
function Verbs({ list, onProgress, onDone }: P & { list: VerbCardData[] }) {
  const [i, setI] = useState(0);
  const { t } = useT();
  const go = (n: number) => { onProgress(n / list.length); if (n < list.length) setI(n); else onDone(); };
  return (
    <Frame foot={<Next onNext={() => go(i + 1)} onBack={i > 0 ? () => go(i - 1) : undefined} />}>
      <p className="lp-task">{t('path.task.verbs')} <span className="lp-count">{i + 1} / {list.length}</span></p>
      <VerbCard key={i} v={list[i]} />
    </Frame>
  );
}
function VerbCard({ v }: { v: VerbCardData }) {
  const { t } = useT();
  const { at, play, say, stop } = useReader();
  const lines = PERSONS.map(p => ({ de: `${p.split('/')[0]} ${v.present[p]}` }));
  useAutoPlay(() => { play([{ de: v.verb }]); });
  return (
    <section className="lp-card">
      <div className="lp-verb-head">
        <div>
          <h2 className="lp-h2">{v.verb}</h2>
          <p className="lp-sub">{v.meaning}{v.irregular ? ` · ${t('path.irregular')}` : ''}</p>
        </div>
        <PlayButton playing={at >= 0} onPlay={() => play(lines)} onStop={stop} label={t('path.play')} />
      </div>
      <div className="lp-verb">
        {PERSONS.map((p, i) => (
          <button key={p} type="button" className={at === i ? 'on' : ''} onClick={() => say(lines, i)}><span>{p}</span><b>{v.present[p]}</b></button>
        ))}
      </div>
      <p className="lp-sub">{t('path.past')}: <strong>{v.praet ? `er ${v.praet} · er ${v.perfekt}` : `er ${v.perfekt}`}</strong></p>
    </section>
  );
}

/* ── Grammar ────────────────────────────────────────────────────────────── */
function Grammar({ step, onDone }: P & { step: Of<'grammar'> }) {
  const { t } = useT();
  return (
    <Frame wide foot={<Next onNext={() => onDone()} label={t('path.toExercises')} />}>
      <p className="lp-task">{t(step.sections.some(s => lessonVideoOf(s.title)) ? 'path.task.grammarVideo' : 'path.task.grammar')}</p>
      {step.sections.map(s => (
        <section key={s.title} className="lp-card lp-gram">
          <h2 className="lp-h2">{withoutLevels(s.title).replace(/^(\d+\.\d+|[A-Z]\.) /, '')}</h2>
          <GrammarBody section={s} />
          {s.title.startsWith('5.5 ') && <PrefixFilmsLink />}
        </section>
      ))}
    </Frame>
  );
}

/* ── Dialogue: listen and read ──────────────────────────────────────────── */
function Bubble({ line, on, english, onTap }: { line: Line; on: boolean; english: boolean; onTap: () => void }) {
  return (
    <button type="button" className={`lp-bubble ${line.side}${on ? ' on' : ''}`} onClick={onTap}>
      <small>{line.who}</small>
      <span lang="de">{line.de}</span>
      {english && <i>{line.en}</i>}
    </button>
  );
}
function Dialog({ d, onDone }: P & { d: Dialogue }) {
  const { t } = useT();
  const { at, play, say, stop } = useDialogue();
  const [en, setEn] = useState(false);
  return (
    <Frame foot={<Next onNext={() => onDone()} />}>
      <p className="lp-task">{t('path.task.dialog')}</p>
      <h2 className="lp-h2">{d.title}</h2>
      <p className="lp-sub">{d.about}</p>
      <div className="lp-tools">
        <PlayButton playing={at >= 0} onPlay={() => play(d)} onStop={stop} label={t('path.playDialog')} />
        <Toggle on={en} onChange={setEn} />
      </div>
      <div className="lp-chat">{d.lines.map((l, i) => <Bubble key={i} line={l} on={at === i} english={en} onTap={() => say(d, i)} />)}</div>
    </Frame>
  );
}
function Toggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useT();
  return <button type="button" className={`lp-play soft${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onChange(!on)}>🇬🇧 {on ? t('path.hideEnglish') : t('path.showEnglish')}</button>;
}

/* ── Role play: the learner says one side of the dialogue aloud ─────────── */
function Role({ d, onProgress, onDone }: P & { d: Dialogue }) {
  const { t } = useT();
  const { at, say } = useDialogue();
  const names = useMemo(() => ({ left: d.lines.find(l => l.side === 'left')!.who, right: d.lines.find(l => l.side === 'right')!.who }), [d]);
  const [me, setMe] = useState<Line['side'] | null>(null);
  const [n, setN] = useState(0);              // the line it is about now
  const [shown, setShown] = useState(false);  // the learner has looked at the German sentence

  const go = (i: number, side: Line['side']) => {
    if (i >= d.lines.length) { onDone(); return; }
    onProgress(i / d.lines.length);
    setN(i); setShown(false);
    if (d.lines[i].side !== side) say(d, i);
  };

  if (!me) return (
    <Frame foot={<p className="lp-hint">{t('path.role.pick')}</p>}>
      <p className="lp-task">{t('path.task.role')}</p>
      <h2 className="lp-h2">{d.title}</h2>
      <p className="lp-sub">{d.about}</p>
      <p className="lp-lead">{t('path.role.how')}</p>
      <div className="lp-opts">
        {(['left', 'right'] as const).map(s => (
          <button key={s} type="button" className="lp-opt" onClick={() => { setMe(s); go(0, s); }}>🎭 {t('path.role.as', { name: names[s] })}</button>
        ))}
      </div>
    </Frame>
  );

  const line = d.lines[n];
  const mine = line.side === me;
  return (
    <Frame foot={mine && !shown
      ? <Next key="show" onNext={() => { setShown(true); say(d, n); }} label={t('path.role.check')} />
      : <Next key={n} onNext={() => go(n + 1, me)} />}>
      <p className="lp-task">{t('path.task.role')} <span className="lp-count">{n + 1} / {d.lines.length}</span></p>
      <div className="lp-chat">
        {d.lines.slice(0, n).map((l, i) => <Bubble key={i} line={l} on={at === i} english={false} onTap={() => say(d, i)} />)}
        {mine && !shown
          ? <div className={`lp-bubble ${line.side} ask`}><small>🎙 {t('path.role.you')}</small><span>{line.en}</span></div>
          : <Bubble line={line} on={at === n} english onTap={() => say(d, n)} />}
      </div>
    </Frame>
  );
}

/* ── Stories: read along, or listen first ───────────────────────────────── */
function StoryStep({ s, listen, onDone }: P & { s: Story; listen: boolean }) {
  const { t } = useT();
  const { at, play, say, stop } = useDialogue(s.key);
  const word = useReader();
  const [text, setText] = useState(!listen);
  const [en, setEn] = useState(false);
  const talk = useMemo(() => ({ key: s.key, lines: [s.title, ...s.de.flat()].map(de => ({ de })) }), [s]);   // the title is line 0
  // Where each paragraph starts in the list of all sentences
  const starts = useMemo(() => s.de.map((_, p) => s.de.slice(0, p).reduce((n, x) => n + x.length, 1)), [s]);
  return (
    <Frame foot={<Next onNext={() => onDone()} />}>
      <p className="lp-task">{listen ? t('path.task.storyListen') : t('path.task.story')}</p>
      <h2 className="lp-h2">{s.title}</h2>
      <p className="lp-sub">{s.titleEn}</p>
      <div className="lp-tools">
        <PlayButton playing={at >= 0} onPlay={() => play(talk)} onStop={stop} label={t('path.playStory')} />
        {text ? <Toggle on={en} onChange={setEn} /> : <button type="button" className="lp-play soft" onClick={() => setText(true)}>📄 {t('path.showText')}</button>}
      </div>
      {text && (
        <section className="lp-card lp-story">
          {s.de.map((par, p) => (
            <div key={p}>
              <p lang="de">{par.map((x, i) => {
                const k = starts[p] + i;
                return <span key={i} className={at === k ? 'on' : ''} onClick={() => say(talk, k)}>{x} </span>;
              })}</p>
              {en && <p className="en">{s.en[p]}</p>}
            </div>
          ))}
        </section>
      )}
      <h3 className="lp-h3">{t('path.newWords')}</h3>
      <div className="lp-gloss">{s.vocab.map(v => <button key={v.de} type="button" onClick={() => { stop(); void word.play([{ de: v.de }]); }}><b>{v.de}</b> {v.en}</button>)}</div>
    </Frame>
  );
}

/* ── Writing: fill the gaps of a model text ─────────────────────────────── */
/** "[z.B. Maria]" or "[dein Name]": the learner writes what is true for them */
const isFree = (a: string) => a.includes('[');
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function Write({ x, again, onDone }: P & { x: WritingTask; again: boolean }) {
  const { t } = useT();
  const parts = useMemo(() => x.template.split(/@@(\d+)@@/), [x]);     // text, number, text, number, …
  const gaps = x.answers.length;
  const [bank] = useState(() => shuffle(x.bank));
  const reuse = bank.length < x.answers.filter(a => !isFree(a)).length;   // some tasks use a word twice
  const [fill, setFill] = useState<string[]>(() => Array(gaps).fill(''));
  const [slot, setSlot] = useState(0);
  const [checked, setChecked] = useState(false);

  const typed = (i: number) => isFree(x.answers[i]) || !bank.length;
  const put = (i: number, w: string) => setFill(f => f.map((v, j) => (j === i ? w : v)));
  const tapWord = (w: string) => {
    if (typed(slot) && fill[slot]) return;
    const next = fill.map((v, j) => (j === slot ? w : v));
    setFill(next);
    const free = [...Array(gaps).keys()].map(k => (slot + 1 + k) % gaps).find(k => !next[k] && !typed(k));
    if (free !== undefined) setSlot(free);
  };
  const right = x.answers.filter((a, i) => (isFree(a) ? !!fill[i].trim() : same(a, fill[i]))).length;

  return (
    <Frame foot={checked
      ? <Next onNext={() => onDone()} />
      : <button type="button" className="lp-btn" disabled={fill.some(v => !v.trim())} onClick={() => setChecked(true)}>{t('path.check')}</button>}>
      <p className="lp-task">{again ? t('path.task.writeAgain') : t('path.task.write')}</p>
      <h2 className="lp-h2">{x.title}</h2>
      <p className="lp-lead">{x.scenario}</p>
      <section className="lp-card lp-letter">
        {parts.map((part, k) => {
          if (k % 2 === 0) return <span key={k}>{part}</span>;
          const i = Number(part) - 1;
          const good = isFree(x.answers[i]) || same(x.answers[i], fill[i]);
          const cls = `lp-gap${checked ? (good ? ' ok' : ' no') : slot === i ? ' sel' : ''}`;
          return (
            <span key={k}>
              {typed(i)
                ? <input className={cls} value={fill[i]} readOnly={checked} size={Math.max(8, fill[i].length + 1)} lang="de" spellCheck={false}
                    placeholder={isFree(x.answers[i]) ? x.answers[i].replace(/[[\]]/g, '') : ''} aria-label={`${t('path.gap')} ${i + 1}`}
                    onFocus={() => setSlot(i)} onChange={e => put(i, e.target.value)} />
                : <button type="button" className={cls} disabled={checked} aria-label={fill[i] ? undefined : `${t('path.gap')} ${i + 1}`} onClick={() => { setSlot(i); if (fill[i]) put(i, ''); }}>{fill[i] || '\u00a0'}</button>}
              {checked && !good && <em className="lp-fix">{x.answers[i]}</em>}
            </span>
          );
        })}
      </section>
      {!checked && !!bank.length && (
        <div className="lp-chips">
          {bank.map((w, i) => {
            const spent = !reuse && fill.filter(v => v === w).length > bank.slice(0, i).filter(v => v === w).length;
            return <button key={i} type="button" className="lp-chip" disabled={spent} onClick={() => tapWord(w)}>{w}</button>;
          })}
        </div>
      )}
      {checked && (
        <section className="lp-card">
          <b>{t('path.write.score', { n: right, of: gaps })}</b>
          <p className="lp-sub">{t('path.write.model')}</p>
          {x.tip && <p className="lp-sub">💡 {x.tip}</p>}
        </section>
      )}
    </Frame>
  );
}

/* ── Speaking task ──────────────────────────────────────────────────────── */
function Speak({ step: { x }, onDone }: P & { step: Of<'speak'> }) {
  const { t } = useT();
  const { at, play, stop } = useReader();
  const minutes = Math.ceil(x.duration / 60);
  return (
    <Frame foot={<Next onNext={() => onDone()} label={t('path.speak.done')} />}>
      <p className="lp-task">{t('path.task.speak')}</p>
      <h2 className="lp-h2">{x.title}</h2>
      <section className="lp-card">
        <p className="lp-lead" lang="de">{x.instructions}</p>
        <p className="lp-sub">{x.instructionsEn}</p>
      </section>
      <div className="lp-tools"><PlayButton playing={at >= 0} onPlay={() => play([{ de: x.examplePrompt }])} onStop={stop} label={x.examplePrompt} /></div>
      <p className="lp-sub">{minutes > 3 ? t('path.speak.howLong', { n: minutes }) : t('path.speak.how')}</p>
    </Frame>
  );
}
