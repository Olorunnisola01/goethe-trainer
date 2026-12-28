'use client';

import { useEffect } from 'react';
import { useT } from '@/context/LanguageContext';
import type { ExamEntry } from '@/lib/exam';
import type { HearPart, Item, Recording } from '@/lib/exam/types';
import { useTrack, type Track } from '@/lib/exam/useTrack';
import { Marked, Question, Task, TRUE_FALSE, optionPicks, type ModuleProps } from './shared';

export function Listening({ data, answers, set, review, at, entry, heard, onHeard }: ModuleProps<HearPart[]> & { entry: ExamEntry; heard: string[]; onHeard: (id: string) => void }) {
  const { t } = useT();
  const track = useTrack(entry);
  const { stop } = track;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => stop, [at, review]);

  const part = data[at];
  const count = (recs: HearPart['recs']) => recs.reduce((n, r) => n + r.items.length, 0);
  const before = data.slice(0, at).reduce((n, p) => n + count(p.recs), 1);
  return (
    <div className="ex-col">
      <Task task={part.task} instr={part.instr} />
      {track.mute ? <p className="ex-note" role="alert">{t('exam.noVoice')}</p> : !entry.recorded && !review && <p className="ex-note">{t('exam.deviceVoice')}</p>}
      {part.recs.map((rec, i) => {
        const first = before + count(part.recs.slice(0, i));
        return (
          <section key={rec.id} className="ex-rec">
            <Player rec={rec} label={part.recs.length > 1 ? t('exam.recNo', { n: i + 1 }) : ''} track={track} part={part} names={!entry.recorded}
              heard={heard.includes(rec.id)} onHeard={() => onHeard(rec.id)} review={review} />
            {rec.items.map((item, k) => (
              <Question key={k} n={first + k} item={item} picks={picksOf(item, part)} value={answers[first + k]} onPick={v => set({ [first + k]: v })}
                review={review} row={item.o ? undefined : 'wide'} />
            ))}
            {review && <Script rec={rec} quotes={rec.items.map(x => x.ev)} />}
          </section>
        );
      })}
    </div>
  );
}
const picksOf = (item: Item, part: HearPart) =>
  item.o ? optionPicks(item.o) : part.people ? part.people.map((label, value) => ({ value, label })) : TRUE_FALSE;

/** One button: time to read, then the recording as often as in the exam */
function Player({ rec, label, track, part, heard, onHeard, review, names }: {
  rec: Recording; label: string; track: Track; part: HearPart; heard: boolean; onHeard: () => void; review: boolean; names: boolean;
}) {
  const { t } = useT();
  const now = track.now?.id === rec.id ? track.now : null;
  const start = async () => {
    if (review) { void track.play(rec); return; }
    if (await track.play(rec, { prep: part.prep, plays: part.plays })) onHeard();
  };
  const state = !now ? (heard && !review ? t('exam.heard') : review ? t('exam.hearAgain') : t(part.plays > 1 ? 'exam.twice' : 'exam.once'))
    : now.phase === 'prep' ? t('exam.readFirst', { n: now.left })
      : now.phase === 'gap' ? t('exam.again')
        : `${part.plays > 1 && !review ? t('exam.time', { n: now.n, of: part.plays }) : t('exam.playing')}${names && now.who ? ` · ${now.who}` : ''}`;
  const busy = !!track.now && !now;
  return (
    <div className={`ex-player${now ? ' on' : ''}`}>
      {now && review
        ? <button type="button" className="ex-play" onClick={track.stop} aria-label={t('exam.stop')}>■</button>
        : <button type="button" className="ex-play" onClick={start} disabled={!!now || busy || (heard && !review)} aria-label={t('exam.play')}>{now ? '🔊' : heard && !review ? '✓' : '▶'}</button>}
      <div>
        <b lang="de">{label && <span>{label}</span>}{rec.what}</b>
        <small aria-live="polite">{state}</small>
      </div>
      {now?.phase === 'prep' && <button type="button" className="ex-link" onClick={track.skip}>{t('exam.startNow')}</button>}
    </div>
  );
}

export function Script({ rec, quotes, open }: { rec: Recording; quotes?: (string | undefined)[]; open?: boolean }) {
  const { t } = useT();
  return (
    <details className="ex-script" open={open}>
      <summary>📄 {t('exam.script')}</summary>
      <div lang="de">{rec.lines.map((l, i) => <p key={i}>{l.who && <b>{l.who}: </b>}<Marked text={l.t} quotes={quotes} /></p>)}</div>
    </details>
  );
}
