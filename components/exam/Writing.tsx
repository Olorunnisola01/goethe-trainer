'use client';

import { useT } from '@/context/LanguageContext';
import { WRITING_ROWS, wordCount } from '@/lib/exam';
import type { WriteTask } from '@/lib/exam/types';
import { Rating, Task, type ModuleProps } from './shared';

// What a letter begins and ends with; the closing words may be followed by a name
const HELLO = { informal: /^\s*(liebe|lieber|hallo|hi|hey)(?!\p{L})/iu, opinion: null, formal: /^\s*(sehr geehrte|guten tag)/i };
const BYE = {
  informal: /((grüßen?|gruß|alles liebe|bis bald|bis dann|tschüss?)(?!\p{L})[!.,]?[^.!?]{0,40}[.!]?|\n\s*deine?\s+\p{L}+)\s*$/iu,
  opinion: null,
  formal: /(freundlichen grüßen|freundliche grüße|viele grüße)[\s\S]{0,60}$/i,
};

/** Under half of the words the task counts as missed, as in the real exam */
export const tooShort = (x: WriteTask, text: unknown) => wordCount(String(text ?? '')) < x.words / 2;

export function Writing({ data, answers, set, review, at }: ModuleProps<WriteTask[]>) {
  const { t } = useT();
  const x = data[at];
  const id = `w${at + 1}`;
  const text = String(answers[id] ?? '');
  const n = wordCount(text);
  const hello = HELLO[x.kind], bye = BYE[x.kind];
  const checks: [boolean, string][] = [
    [n >= x.words * .8, t('exam.checkWords', { n, of: x.words })],
    ...(hello ? [[hello.test(text), t('exam.checkHello')] as [boolean, string]] : []),
    ...(bye ? [[bye.test(text), t('exam.checkBye')] as [boolean, string]] : []),
  ];
  return (
    <div className="ex-wide">
      <Task task={x.task} instr={x.instr} min={x.min} />
      <div className="ex-split even">
        <div className="ex-text brief" lang="de">
          <p>{x.situation}</p>
          {x.quote && <blockquote><b>{x.quote.who}</b>{x.quote.text}</blockquote>}
          {!!x.list?.length && <ul>{x.list.map(p => <li key={p}>{p}</li>)}</ul>}
        </div>
        <div className="ex-side free">
          {review
            ? <section className="ex-mine"><h3>{t('exam.yourText')}</h3><p lang="de">{text || t('exam.empty')}</p></section>
            : <textarea lang="de" spellCheck={false} autoCorrect="off" autoCapitalize="off" value={text} onChange={e => set({ [id]: e.target.value })}
                aria-label={t('exam.yourText')} placeholder={t('exam.writeHere')} rows={13} />}
          {!review && <p className={`ex-count${n >= x.words * .8 ? ' ok' : ''}`}>{t('exam.checkWords', { n, of: x.words })}</p>}
          {review && <ul className="ex-checks">{checks.map(([ok, label]) => <li key={label} className={ok ? 'ok' : 'no'}>{ok ? '✓' : '✗'} {label}</li>)}</ul>}
        </div>
      </div>
      {review && (
        <>
          <div className="ex-split even">
            <section className="ex-model"><h3>{t('exam.modelText')}</h3><p lang="de">{x.model}</p></section>
            <section className="ex-model plain"><h3>{t('exam.phrases')}</h3><ul>{x.phrases.map(([de, en]) => <li key={de}><b lang="de">{de}</b>{en}</li>)}</ul></section>
          </div>
          {tooShort(x, text)
            ? <p className="ex-note">{t('exam.tooShort')}</p>
            : <Rating rows={WRITING_ROWS[at]} answers={answers} set={set} ask={k => t(k === 'fulfil' ? `exam.ask.${x.kind}` : `exam.ask.${k}`)} />}
        </>
      )}
    </div>
  );
}
