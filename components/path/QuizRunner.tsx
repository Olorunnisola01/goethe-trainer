'use client';

import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGame } from '@/context/GamificationContext';
import { useT } from '@/context/LanguageContext';
import { speakDE, stopAll } from '@/lib/cloudVoice';
import { getRate } from '@/lib/speechRates';
import { shuffle, typedRight, type ChoiceItem, type MatchItem, type OrderItem, type QuizItem, type TypeItem } from '@/lib/path/quiz';
import { AutoSound, Frame, useEnter } from './Frame';

export interface Miss { q: string; a: string }
export interface QuizResult { right: number; total: number; missed: Miss[] }

interface Props {
  items: QuizItem[];
  /** Wrong answers come back at the end until they are right (not in tests) */
  repeat: boolean;
  /** Text or recording that belongs to the question */
  above?: (part: number, answered: boolean) => ReactNode;
  /** The next question is about another text or recording */
  onLeave?: () => void;
  onProgress: (share: number) => void;
  onDone: (r: QuizResult) => void;
}

const say = (text: string) => { speakDE(text, getRate(text.includes(' ') ? 'deSentence' : 'deWord')); };
const sentence = (it: OrderItem) => it.a.join(' ') + (it.end ?? '');

export function QuizRunner({ items, repeat, above, onLeave, onProgress, onDone }: Props) {
  const { record } = useGame();
  const [queue, setQueue] = useState(() => items.map(item => ({ item, again: false })));
  const [pos, setPos] = useState(0);
  const [ok, setOk] = useState<boolean | null>(null);     // null: not answered yet
  const tally = useRef<QuizResult>({ right: 0, total: items.length, missed: [] });

  const { item, again } = queue[pos];
  const part = item.k === 'choice' ? item.part ?? 0 : 0;
  // More first questions about the same recording: it must not show its words yet
  const more = !!above && queue.slice(pos + 1).some(x => !x.again && x.item.k === 'choice' && (x.item.part ?? 0) === part);

  const answer = (right: boolean) => {
    if (ok !== null) return;
    setOk(right);
    if (!again) {
      if (right) tally.current.right += 1;
      else tally.current.missed.push(solution(item));
      const act = item.k === 'choice' ? item.act : item.k === 'order' ? 'satz' : 'quiz';
      record({ type: act, correct: right, word: 'word' in item ? item.word : undefined, quiet: true });
    }
    if (!right && repeat && item.k !== 'match') setQueue(q => [...q, { item, again: true }]);
  };

  const next = () => {
    if (ok === null) return;
    if (!more || again) { onLeave?.(); stopAll(); }
    onProgress((pos + 1) / queue.length);
    if (pos + 1 < queue.length) { setPos(pos + 1); setOk(null); } else onDone(tally.current);
  };

  // The text above was read with the question before: go straight to this one
  const before = queue[pos - 1];
  const seen = !!above && !!before && before.item.k === 'choice' && (before.item.part ?? 0) === part;
  const head = item.k === 'choice' && above ? above(part, ok !== null && !more) : null;
  const shared = { ok, again, onAnswer: answer, onNext: next, head };
  if (item.k === 'choice') return <Choice key={pos} item={item} seen={seen} {...shared} />;
  if (item.k === 'match') return <Match key={pos} item={item} {...shared} />;
  if (item.k === 'order') return <Order key={pos} item={item} {...shared} />;
  return <Typed key={pos} item={item} {...shared} />;
}

function solution(it: QuizItem): Miss {
  if (it.k === 'choice') return { q: it.q, a: it.o[it.a] };
  if (it.k === 'order') return { q: '🧩', a: sentence(it) };
  if (it.k === 'type') return { q: it.q, a: it.answers[0] };
  return { q: '', a: '' };
}

interface ItemProps<T> {
  item: T;
  ok: boolean | null;
  again: boolean;
  head: ReactNode;
  onAnswer: (right: boolean) => void;
  onNext: () => void;
}

/** What to do, above the question. A repeated question says so. */
function Task({ text, again }: { text: string; again: boolean }) {
  const { t } = useT();
  return <p className="lp-task ask">{again && <span className="lp-again">↻ {t('path.again')}</span>}{text}</p>;
}

function Feedback({ ok, answer, note, onNext }: { ok: boolean; answer?: string; note?: string; onNext: () => void }) {
  const { t } = useT();
  const [why, example] = (note ?? '').split(/\s*E\.g\.,\s*/, 2);   // the German example stands out on a line of its own
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { btn.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className={`lp-fb ${ok ? 'ok' : 'no'}`} role="status">
      <div className="lp-fb-text">
        <b>{ok ? `✓ ${t('path.right')}` : `✗ ${t('path.wrong')}`}</b>
        {!ok && answer && <span className="lp-fb-answer">{t('path.answer')}: <strong>{answer}</strong></span>}
        {why && <span className="lp-fb-note">{why}</span>}
        {example && <span className="gq-ex" lang="de">{example}</span>}
      </div>
      <button ref={btn} type="button" className={`lp-btn ${ok ? 'green' : 'red'}`} onClick={onNext}>{t('path.continue')}</button>
    </div>
  );
}

/* ── One right answer out of up to four ─────────────────────────────────── */
function Choice({ item, ok, again, head, seen, onAnswer, onNext }: ItemProps<ChoiceItem> & { seen: boolean }) {
  const { t } = useT();
  const auto = useContext(AutoSound);
  const [pick, setPick] = useState<number | null>(null);
  const done = ok !== null;

  // Before it is painted: scroll just far enough to show the whole question below its text
  const ask = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const body = ask.current?.closest('.lp-body');
    if (!seen || !ask.current || !body) return;
    const q = ask.current.getBoundingClientRect(), view = body.getBoundingClientRect();
    body.scrollTop += Math.max(0, Math.min(q.bottom - view.bottom + 14, q.top - view.top - 14));
  }, [seen]);

  useEffect(() => {
    if (!item.hear || !(auto || item.hideText)) return;
    const text = item.hear;
    const id = setTimeout(() => say(text), 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the question appears
  }, []);

  const choose = (i: number) => {
    if (done || i >= item.o.length) return;
    setPick(i);
    onAnswer(i === item.a);
    if (item.after && auto) say(item.after);
  };
  const chooseNow = useRef(choose);
  useEffect(() => { chooseNow.current = choose; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (/^[1-4]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) chooseNow.current(Number(e.key) - 1); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const task = item.hideText ? t('path.task.hear') : item.word ? t('path.task.meaning') : item.task ?? t('path.task.choose');
  return (
    <Frame foot={done
      ? <Feedback ok={ok} answer={item.o[item.a]} note={item.hideText ? `${item.q}${item.e ? ` · ${item.e}` : ''}` : item.e} onNext={onNext} />
      : <p className="lp-hint">{t('path.pick')}</p>}>
      {head}
      <div ref={ask}>
      <Task text={task} again={again} />
      {item.img && <Picture src={item.img} />}
      {item.sub && <p className="lp-sub">{item.sub}</p>}
      {item.hideText
        ? <button type="button" className="lp-ear" onClick={() => say(item.hear!)} aria-label={t('path.listen')}>🔊</button>
        : (
          <h2 className="lp-q">
            {item.hear && <button type="button" className="lp-say" onClick={() => say(item.hear!)} aria-label={t('path.listen')}>🔊</button>}
            {item.q}
          </h2>
        )}
      <div className="lp-opts">
        {item.o.map((o, i) => (
          <button key={i} type="button" disabled={done} onClick={() => choose(i)}
            className={`lp-opt${done && i === item.a ? ' ok' : ''}${done && i === pick && i !== item.a ? ' no' : ''}`}>
            <span className="lp-key" aria-hidden="true">{i + 1}</span>{o}
          </button>
        ))}
      </div>
      </div>
    </Frame>
  );
}

function Picture({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- static export: small pre-sized WebP files
  return <img className="lp-pic" src={src} alt="" />;
}

/* ── Pairs: German on the left, English on the right ────────────────────── */
function Match({ item, ok, again, onAnswer, onNext }: ItemProps<MatchItem>) {
  const { t } = useT();
  const auto = useContext(AutoSound);
  const [right] = useState(() => shuffle(item.pairs.map((_, i) => i)));
  const [sel, setSel] = useState<{ side: 'de' | 'en'; i: number } | null>(null);
  const [found, setFound] = useState<number[]>([]);
  const [bad, setBad] = useState<{ de: number; en: number } | null>(null);
  const slips = useRef(0);

  useEffect(() => {
    if (!bad) return;
    const id = setTimeout(() => setBad(null), 600);
    return () => clearTimeout(id);
  }, [bad]);

  const tap = (side: 'de' | 'en', i: number) => {
    if (found.includes(i)) return;
    if (side === 'de' && auto) say(item.pairs[i].de);
    if (!sel || sel.side === side) { setSel({ side, i }); return; }
    setSel(null);
    if (sel.i === i) {
      const all = [...found, i];
      setFound(all);
      if (all.length === item.pairs.length) onAnswer(slips.current < 2);
    } else {
      slips.current += 1;
      setBad(side === 'de' ? { de: i, en: sel.i } : { de: sel.i, en: i });
    }
  };
  const cls = (side: 'de' | 'en', i: number) =>
    `lp-opt pair${found.includes(i) ? ' ok' : ''}${sel?.side === side && sel.i === i ? ' sel' : ''}${bad?.[side] === i ? ' no' : ''}`;

  return (
    <Frame foot={ok !== null
      ? <Feedback ok note={ok ? undefined : t('path.matchSlips')} onNext={onNext} />
      : <p className="lp-hint">{found.length} / {item.pairs.length}</p>}>
      <Task text={t('path.task.match')} again={again} />
      <div className="lp-match">
        <div lang="de">{item.pairs.map((p, i) => <button key={i} type="button" className={cls('de', i)} onClick={() => tap('de', i)} disabled={found.includes(i)}>{p.de}</button>)}</div>
        <div lang="en">{right.map(i => <button key={i} type="button" className={cls('en', i)} onClick={() => tap('en', i)} disabled={found.includes(i)}>{item.pairs[i].en}</button>)}</div>
      </div>
    </Frame>
  );
}

/* ── Put the words in order ─────────────────────────────────────────────── */
function Order({ item, ok, again, onAnswer, onNext }: ItemProps<OrderItem>) {
  const { t } = useT();
  const auto = useContext(AutoSound);
  const chips = useMemo(() => {
    let c = shuffle(item.a.map((_, i) => i));
    for (let n = 0; n < 5 && c.every((x, i) => x === i); n++) c = shuffle(c);
    return c;
  }, [item]);
  const [line, setLine] = useState<number[]>([]);
  const done = ok !== null;

  const check = () => {
    onAnswer(line.map(i => item.a[i]).join(' ') === item.a.join(' '));
    if (auto) say(sentence(item));
  };
  const ready = !done && line.length === item.a.length;
  useEnter(check, ready);

  return (
    <Frame foot={done
      ? <Feedback ok={ok} answer={sentence(item)} note={item.e} onNext={onNext} />
      : <button type="button" className="lp-btn" disabled={!ready} onClick={check}>{t('path.check')}</button>}>
      <Task text={t('path.task.order')} again={again} />
      <div className={`lp-line${done ? (ok ? ' ok' : ' no') : ''}`}>
        {line.map(i => <button key={i} type="button" className="lp-chip" disabled={done} onClick={() => setLine(l => l.filter(x => x !== i))}>{item.a[i]}</button>)}
        {item.end && <span className="lp-end">{item.end}</span>}
      </div>
      <div className="lp-chips">
        {chips.map(i => <button key={i} type="button" className="lp-chip" disabled={done || line.includes(i)} onClick={() => setLine(l => [...l, i])}>{item.a[i]}</button>)}
      </div>
    </Frame>
  );
}

/* ── Write the German word ──────────────────────────────────────────────── */
function Typed({ item, ok, again, onAnswer, onNext }: ItemProps<TypeItem>) {
  const { t } = useT();
  const auto = useContext(AutoSound);
  const [text, setText] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const done = ok !== null;
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, []);

  const check = () => {
    if (done || !text.trim()) return;
    onAnswer(typedRight(text, item.answers));
    if (auto) say(item.word.de);
  };
  const add = (c: string) => {
    const el = field.current;
    const at = el?.selectionStart ?? text.length;
    setText(text.slice(0, at) + c + text.slice(el?.selectionEnd ?? at));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + 1, at + 1); });
  };

  return (
    <Frame foot={done
      ? <Feedback ok={ok} answer={item.answers[0]} note={ok ? item.answers[0] : undefined} onNext={onNext} />
      : <button type="button" className="lp-btn" disabled={!text.trim()} onClick={check}>{t('path.check')}</button>}>
      <Task text={t('path.task.type')} again={again} />
      {item.img && <Picture src={item.img} />}
      <h2 className="lp-q">{item.q}</h2>
      <form onSubmit={e => { e.preventDefault(); check(); }}>
        <input ref={field} className={`lp-input${done ? (ok ? ' ok' : ' no') : ''}`} value={text} onChange={e => setText(e.target.value)} readOnly={done}
          lang="de" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} placeholder={t('path.typeHere')} aria-label={t('path.typeHere')} />
      </form>
      <div className="lp-chips">
        {['ä', 'ö', 'ü', 'ß'].map(c => <button key={c} type="button" className="lp-chip" disabled={done} onClick={() => add(c)}>{c}</button>)}
      </div>
    </Frame>
  );
}
