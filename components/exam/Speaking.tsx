'use client';

import { useEffect } from 'react';
import { useT } from '@/context/LanguageContext';
import { SPEAKING_ROWS, clock, type ExamEntry } from '@/lib/exam';
import type { Recording, Speaking as Data, Turn } from '@/lib/exam/types';
import { useTrack, type Track } from '@/lib/exam/useTrack';
import type { Recorder } from '@/lib/exam/useRecorder';
import { Script } from './Listening';
import { Rating, Task, type ModuleProps } from './shared';

/* Part 0 is the time to prepare, then the three parts of the exam. The partner
   is played by recordings; the learner's answers are recorded in the browser. */

export function Speaking({ data, answers, set, review, at, entry, mic }: ModuleProps<Data> & { entry: ExamEntry; mic: Recorder }) {
  const track = useTrack(entry);
  const { stop } = track;
  const stopMic = mic.stop;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => { stop(); stopMic(); }, [at, review]);

  const { t } = useT();
  const topic = typeof answers.topic === 'number' ? answers.topic : undefined;
  const chosen = data.talk.topics[topic ?? 0];
  const common = { track, mic, review };
  const voice = track.mute && <p className="ex-note" role="alert">{t('exam.noVoice')}</p>;
  const ask = (k: string) => t(`exam.say.${k}`);
  const notes = (id: string, label: string) => <Notes id={id} label={label} answers={answers} set={set} />;

  if (at === 0) return (
    <div className="ex-col">
      <Task task={t('exam.prepTask')} instr="Bereiten Sie sich allein auf alle drei Teile vor. Machen Sie Notizen, aber schreiben Sie keine ganzen Sätze. In der Prüfung sprechen Sie frei." />
      <section className="ex-block"><h3>Teil 1 <span>{t('exam.about', { n: data.plan.min })}</span></h3><Plan data={data} />{notes('n1', t('exam.notes'))}</section>
      <section className="ex-block"><h3>Teil 2 <span>{t('exam.about', { n: data.talk.min })}</span></h3><p>{t('exam.chooseTopic')}</p><Topics data={data} topic={topic} set={set} />{notes('n2', t('exam.notes'))}</section>
      <section className="ex-block"><h3>Teil 3 <span>{t('exam.about', { n: data.react.min })}</span></h3><p>{t('exam.part3Info')}</p></section>
    </div>
  );

  if (at === 1) return (
    <div className="ex-col">
      <Task task={data.plan.task} instr={data.plan.instr} min={data.plan.min} />
      <Plan data={data} />
      {!review && notes('n1', t('exam.notes'))}
      {!review && <Mic mic={mic} />}
      {voice}
      {data.plan.turns.map((x, i) => <Exchange key={x.id} turn={{ who: 'Erik', v: 'm', ...x }} no={i + 1} {...common} />)}
      {review && <Rating rows={SPEAKING_ROWS[0]} answers={answers} set={set} ask={k => (k === 'fulfil' ? t('exam.say.plan') : ask(k))} />}
    </div>
  );

  if (at === 2) return (
    <div className="ex-col">
      <Task task={data.talk.task} instr={data.talk.instr} />
      <Topics data={data} topic={topic} set={set} fixed={review} />
      {!review && notes('n2', t('exam.notes'))}
      {!review && <Mic mic={mic} />}
      <Answer id="talk" mic={mic} review={review} long />
      <ol className="ex-slides">
        {data.talk.slides.map(([title, text], i) => (
          <li key={title}><div lang="de"><b>{title}</b><p>{text}</p></div>{review && <p className="ex-said" lang="de">{chosen.model[i]}</p>}</li>
        ))}
      </ol>
      {review && <Rating rows={SPEAKING_ROWS[1]} answers={answers} set={set} ask={k => (k === 'fulfil' ? t('exam.say.talk') : ask(k))} />}
    </div>
  );

  return (
    <div className="ex-col">
      <Task task={t('exam.part3Task')} instr="Nach Ihrer Präsentation stellen Ihr Partner und die Prüferin je eine Frage. Danach hören Sie die Präsentation Ihres Partners." min={data.react.min} />
      {!review && <Mic mic={mic} />}
      {voice}
      <h3 className="ex-h3">{t('exam.yourTalk')}: <span lang="de">{chosen.title}</span></h3>
      {chosen.ask.map((x, i) => <Exchange key={x.id} turn={x} no={i + 1} {...common} />)}
      <h3 className="ex-h3">{t('exam.partnerTalk')}: <span lang="de">{data.react.title}</span></h3>
      <Task task={data.react.task} instr={data.react.instr} />
      <section className="ex-block">
        <Hear rec={data.react.rec} track={track} who="Erik" />
        {review && <Script rec={data.react.rec} />}
        <p className="ex-cue">🎙 {data.react.cue}</p>
        <Answer id="react" mic={mic} review={review} busy={!!track.now} />
        {review && <p className="ex-said" lang="de">{data.react.model}</p>}
      </section>
      {review && <Rating rows={SPEAKING_ROWS[2]} answers={answers} set={set} ask={k => (k === 'fulfil' ? t('exam.say.react') : ask(k))} />}
    </div>
  );
}

function Plan({ data }: { data: Data }) {
  return <div className="ex-text brief" lang="de"><p>{data.plan.situation}</p><ul>{data.plan.list.map(p => <li key={p}>{p}</li>)}</ul></div>;
}

function Topics({ data, topic, set, fixed }: { data: Data; topic?: number; set: (c: Record<string, number>) => void; fixed?: boolean }) {
  return (
    <div className="ex-topics" role="radiogroup">
      {data.talk.topics.map((x, i) => (fixed && i !== (topic ?? 0) ? null : (
        <button key={x.title} type="button" role="radio" aria-checked={topic === i} disabled={fixed} className={topic === i || fixed ? 'on' : ''} onClick={() => set({ topic: i })} lang="de">
          <small>Thema {i + 1}</small>{x.title}
        </button>
      )))}
    </div>
  );
}

function Notes({ id, label, answers, set }: Pick<ModuleProps<unknown>, 'answers' | 'set'> & { id: string; label: string }) {
  return <label className="ex-notes">✏️ {label}<textarea rows={3} lang="de" spellCheck={false} value={String(answers[id] ?? '')} onChange={e => set({ [id]: e.target.value })} /></label>;
}

function Mic({ mic }: { mic: Recorder }) {
  const { t } = useT();
  return <p className="ex-note">{mic.failed ? t('exam.noMic') : t('exam.micInfo')}</p>;
}

/** The partner says something, the learner answers */
function Exchange({ turn, no, track, mic, review }: { turn: Turn; no: number; track: Track; mic: Recorder; review: boolean }) {
  const rec: Recording = { id: turn.id, lines: [{ v: turn.v ?? 'm', who: turn.who, t: turn.t }] };
  return (
    <section className="ex-block">
      <Hear rec={rec} track={track} who={turn.who ?? ''} no={no} />
      {review && <p className="ex-said partner" lang="de">{turn.t}</p>}
      <p className="ex-cue">🎙 {turn.cue}</p>
      <Answer id={turn.id} mic={mic} review={review} busy={!!track.now} />
      {review && <p className="ex-said" lang="de">{turn.model}</p>}
    </section>
  );
}

function Hear({ rec, track, who, no }: { rec: Recording; track: Track; who: string; no?: number }) {
  const { t } = useT();
  const on = track.now?.id === rec.id;
  return (
    <div className={`ex-player${on ? ' on' : ''}`}>
      <button type="button" className="ex-play" onClick={() => (on ? track.stop() : void track.play(rec))} aria-label={on ? t('exam.stop') : t('exam.play')}>{on ? '■' : '▶'}</button>
      <div><b lang="de">{no && <span>{no}</span>}{who}</b><small>{on ? t('exam.playing') : t('exam.listen')}</small></div>
    </div>
  );
}

function Answer({ id, mic, review, long, busy }: { id: string; mic: Recorder; review: boolean; long?: boolean; busy?: boolean }) {
  const { t } = useT();
  const on = mic.on === id;
  const take = mic.takes[id];
  if (review) return <div className="ex-answer"><b>{t('exam.yourAnswer')}</b>{take ? <audio controls src={take} /> : <small>{t('exam.noTake')}</small>}<b>{t('exam.modelAnswer')}</b></div>;
  return (
    <div className="ex-answer row">
      <button type="button" className={`lp-play${on ? ' ex-live' : ' soft'}`} disabled={busy && !on} onClick={() => (on ? mic.stop() : void mic.start(id))}>
        {on ? `■ ${t('exam.recStop')} ${clock(mic.secs)}` : `● ${t(take ? 'exam.recAgain' : long ? 'exam.recTalk' : 'exam.recStart')}`}
      </button>
      {take && !on && <audio controls src={take} />}
    </div>
  );
}
