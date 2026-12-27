'use client';

/* "The 12 prefixes, one by one": the films under grammar lesson 5.5. Each prefix is
   a button in the colour it has in its film; the film opens below with its verbs. */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { clock, readWatched } from '@/lib/lessonVideos';
import { PREFIX_FILMS, type PrefixFilm } from '@/lib/prefixFilms';
import { LessonVideo } from './LessonVideo';

const PREFIXES = PREFIX_FILMS.filter(f => f.color);
const [FIRST] = PREFIX_FILMS;
const LAST = PREFIX_FILMS[PREFIX_FILMS.length - 1];
const TOTAL = Math.round(PREFIX_FILMS.reduce((s, f) => s + f.sec, 0) / 60);
const VERBS = PREFIXES.reduce((s, f) => s + (f.verbs ?? 0), 0);

export type FilmStart = { no: string; t: number; key: number };

export function PrefixFilms({ start }: {
  /** From a link: "5.5-an" opens that film at a second, "5.5-films" only shows the list. */
  start?: FilmStart;
}) {
  const [open, setOpen] = useState<FilmStart | undefined>(start);
  const [seen, setSeen] = useState(start);
  /** Plays at once after a link or "Next"; a tap on a prefix only opens the film. */
  const [playing, setPlaying] = useState(!!start);
  if (start !== seen) { setSeen(start); if (start) { setOpen(start); setPlaying(true); } }
  const box = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const film = PREFIX_FILMS.find(f => f.no === open?.no);
  const next = film && PREFIX_FILMS[PREFIX_FILMS.indexOf(film) + 1];

  useEffect(() => {
    if (open) (stage.current ?? box.current)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [open]);

  const watched = readWatched();
  const pick = (f: PrefixFilm, play = false) => {
    const w = watched[f.no];
    setPlaying(play);
    setOpen(o => (o?.no === f.no && !play ? undefined : { no: f.no, t: w && w.t < f.sec - 15 ? w.t : 0, key: (o?.key ?? 0) + 1 }));
  };
  const share = (f: PrefixFilm) => { const w = watched[f.no]; return !w ? 0 : w.done ? 100 : Math.min(100, (w.t / f.sec) * 100); };

  const extra = (f: PrefixFilm, label: string) => (
    <button type="button" className={`pf-extra${f === film ? ' on' : ''}`} aria-expanded={f === film} onClick={() => pick(f)}>
      <span>{label}</span><b>{watched[f.no]?.done ? '✓ ' : '▶ '}{f.title}</b><i>{clock(f.sec)}</i>
    </button>
  );

  return (
    <section className="pf" ref={box} aria-label="The 12 prefixes, one by one">
      <h3>🧩 The 12 prefixes, one by one <span>{PREFIX_FILMS.length} films · {Math.floor(TOTAL / 60)} h {TOTAL % 60} min</span></h3>
      <p>
        Slow films that take {VERBS} separable verbs apart: the simple verb, the little prefix, and the story that joins them.
        Many are A1 and A2 verbs. The harder ones can wait until B1 or B2.
      </p>
      {extra(FIRST, 'Start here')}
      <div className="pf-grid">
        {PREFIXES.map(f => (
          <button
            key={f.no} type="button" className={f === film ? 'on' : ''} aria-expanded={f === film}
            style={{ '--c': f.color![0] } as CSSProperties} onClick={() => pick(f)}
          >
            <b lang="de">{f.title}</b>
            <span>{f.en}</span>
            <i>{watched[f.no]?.done ? '✓ ' : ''}{f.verbs} verbs · {Math.round(f.sec / 60)} min</i>
            {share(f) > 0 && <u style={{ width: `${share(f)}%` }} />}
          </button>
        ))}
      </div>
      {extra(LAST, 'To finish')}
      {film && open && (
        <div className="pf-film" ref={stage} style={film.color && ({ '--c': film.color[0] } as CSSProperties)}>
          <h4>{film.color ? <><b lang="de">{film.title}</b> {film.en}</> : film.title}</h4>
          <LessonVideo
            key={film.no} video={film} start={playing ? open : undefined}
            next={next?.title} onNext={next && (() => pick(next, true))}
          />
        </div>
      )}
    </section>
  );
}
