'use client';

import { useRef, type ReactNode } from 'react';
import { useT } from '@/context/LanguageContext';
import { itemsOf } from '@/lib/exam';
import type { ReadPart, ReadText } from '@/lib/exam/types';
import { Marked, Question, Task, TRUE_FALSE, YES_NO, optionPicks, type ModuleProps } from './shared';

export function Reading({ data, answers, set, review, at }: ModuleProps<ReadPart[]>) {
  const part = data[at];
  const first = data.slice(0, at).reduce((n, p) => n + itemsOf(p).length, 1);
  const common = { answers, set, review };
  return (
    <div className="ex-wide">
      <Task task={part.task} instr={part.instr} min={part.min} lead={part.lead} />
      {'texts' in part && part.texts.map((x, i) => (
        <Text key={x.title} text={x} first={first + part.texts.slice(0, i).reduce((n, y) => n + y.items.length, 0)} {...common} />
      ))}
      {part.kind === 'ads' && <Ads part={part} first={first} {...common} />}
      {part.kind === 'yn' && (
        <div className="ex-comments">
          {part.items.map((item, i) => (
            <Question key={i} n={first + i} item={item} picks={YES_NO} value={answers[first + i]} onPick={v => set({ [first + i]: v })} review={review} row="wide">
              <b className="ex-who">{item.who}</b>
              <Marked text={item.text ?? ''} quotes={review ? [item.ev] : undefined} />
            </Question>
          ))}
        </div>
      )}
    </div>
  );
}
type Common = Pick<ModuleProps<unknown>, 'answers' | 'set' | 'review'>;

/** What to read and, beside it, the questions; on the phone two buttons jump between them */
function Split({ left, right, ads }: { left: ReactNode; right: ReactNode; ads?: boolean }) {
  const { t } = useT();
  const read = useRef<HTMLDivElement>(null), ask = useRef<HTMLDivElement>(null);
  const to = (el: HTMLElement | null) => el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="ex-split">
      <div className="ex-jump">
        <button type="button" onClick={() => to(read.current)}>📄 {t(ads ? 'exam.toAds' : 'exam.toText')}</button>
        <button type="button" onClick={() => to(ask.current)}>❓ {t('exam.toQuestions')}</button>
      </div>
      <div className="ex-read" lang="de" ref={read}>{left}</div>
      <div className="ex-side" ref={ask}>{right}</div>
    </div>
  );
}

function Text({ text, first, answers, set, review }: Common & { text: ReadText; first: number }) {
  const quotes = review ? text.items.map(i => i.ev) : undefined;
  return (
    <Split
      left={<article className="ex-text">
        <h2>{text.title}</h2>
        {text.source && <p className="ex-source">{text.source}</p>}
        {text.paras.map((p, i) => {
          const head = p.match(/^[^\n]*\p{L}(?=\n)/u)?.[0];              // a rule: its first line is a title without a full stop
          return <p key={i}>{head && <b>{head}</b>}<Marked text={head ? p.slice(head.length + 1) : p} quotes={quotes} /></p>;
        })}
      </article>}
      right={text.items.map((item, i) => (
        <Question key={i} n={first + i} item={item} picks={item.o ? optionPicks(item.o) : TRUE_FALSE} value={answers[first + i]}
          onPick={v => set({ [first + i]: v })} review={review} row={item.o ? undefined : 'wide'} />
      ))} />
  );
}

const LETTERS = 'abcdefghij';
function Ads({ part, first, answers, set, review }: Common & { part: Extract<ReadPart, { kind: 'ads' }>; first: number }) {
  const { t } = useT();
  const taken = part.items.map((_, i) => answers[first + i]);
  return (
    <Split ads
      left={<div className="ex-ads">
        {part.ads.map((ad, i) => (
          <article key={ad.title} className={!review && taken.includes(i) ? 'used' : ''}>
            <h3><b>{LETTERS[i]}</b>{ad.title}</h3>
            <p><Marked text={ad.text} quotes={review ? part.items.filter(x => x.a === i).map(x => x.ev) : undefined} /></p>
          </article>
        ))}
      </div>}
      right={part.items.map((item, i) => (
        <Question key={i} n={first + i} item={item} value={answers[first + i]} onPick={v => set({ [first + i]: v })} review={review} row="small"
          picks={[...part.ads.map((_, a) => ({ value: a, label: LETTERS[a], off: taken.some((v, k) => v === a && k !== i), name: t('exam.ad', { n: LETTERS[a] }) })),
            { value: -1, label: '0', name: t('exam.noAd') }]} />
      ))} />
  );
}
