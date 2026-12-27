'use client';

/* The video of a grammar lesson: poster, player and chapter buttons. Sentences in
   the lesson text start it at their own moment (GrammarBody). While it plays and
   the learner scrolls on, it moves to the corner of the screen. */

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { clock, posterSrc, readWatched, saveWatched, videoSrc, type FilmInfo, type LessonVideo as Video } from '@/lib/lessonVideos';

export interface LessonPlayer { play: (from?: number) => void }

const PlayIcon = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z" /></svg>
);

/** "zurück|schlagen": on a narrow phone the line may only break after the prefix. */
function VerbName({ name }: { name: string }) {
  const [a, b] = name.split('|');
  return <b>{a}{b && <wbr />}{b}</b>;
}

export function LessonVideo({ video, ref, start, next, onNext }: {
  /** A film with `gloss` lists its verbs with their meaning instead of chapters (PrefixFilms). */
  video: FilmInfo & { gloss?: string[] };
  ref?: Ref<LessonPlayer>;
  /** Play from here as soon as the card appears (opened from the video row or a link). */
  start?: { t: number; key: number };
  next?: string;
  onNext?: () => void;
}) {
  const el = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const inView = useRef(true);
  const saved = useRef(0);
  const [resume, setResume] = useState(() => { const w = readWatched()[video.no]; return w && w.t > 15 && w.t < video.sec - 15 ? w.t : 0; });
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [step, setStep] = useState(-1);
  const [mini, setMini] = useState(false);
  const [big, setBig] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const play = useCallback((from?: number) => {
    const v = el.current;
    if (!v) return;
    setFailed(false); setEnded(false);
    if (from !== undefined) v.currentTime = from;
    v.play().then(() => setStarted(true)).catch((e: Error) => {
      // Without a click the browser may refuse to start: offer the button at that moment instead.
      if (e.name === 'NotAllowedError' && from) setResume(from);
      else if (e.name === 'NotSupportedError') setFailed(true);
    });
  }, []);
  useImperativeHandle(ref, () => ({ play }), [play]);

  useEffect(() => { if (start) play(start.t); }, [start, play]);

  // Off the screen while playing → the small player in the corner
  useEffect(() => {
    if (!box.current) return;
    const io = new IntersectionObserver(([e]) => {
      inView.current = e.isIntersecting;
      if (e.isIntersecting) setMini(false);
      else if (el.current && !el.current.paused) setMini(true);
    }, { threshold: 0.25 });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!big) return;
    const old = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false); };
    window.addEventListener('keydown', esc);
    return () => { document.documentElement.style.overflow = old; window.removeEventListener('keydown', esc); };
  }, [big]);

  const onPlay = () => {
    document.querySelectorAll<HTMLVideoElement>('video.lv-video').forEach(v => { if (v !== el.current) v.pause(); });
    setStarted(true); setEnded(false);
    if (!inView.current) setMini(true);
  };
  const onTime = () => {
    const t = el.current?.currentTime ?? 0;
    let i = -1;
    video.steps.forEach(([, s], n) => { if (t >= s - 0.4) i = n; });
    setStep(i);
    if (Math.abs(t - saved.current) >= 5) { saved.current = t; saveWatched(video.no, { t }); }
  };
  const onEnded = () => { saveWatched(video.no, { t: 0, done: true }); setEnded(true); setBig(false); setMini(false); setResume(0); };

  const copy = async () => {
    const t = Math.floor(el.current?.currentTime ?? 0);
    try {
      await navigator.clipboard.writeText(`${location.origin}/grammatik?lesson=${video.no}${t > 3 ? `&t=${t}` : ''}`);
      setCopied(true); setTimeout(() => setCopied(false), 1800);
    } catch { /* no clipboard permission */ }
  };

  return (
    <section className="lv" aria-label={`Video lesson ${video.no}: ${video.title}`}>
      <div className="lv-box" ref={box}>
        <div className={`lv-stage${mini && !big ? ' mini' : ''}${big ? ' big' : ''}`}>
          <video
            ref={el} className="lv-video" src={videoSrc(video)} poster={posterSrc(video)}
            preload="none" playsInline controls={started && !ended} controlsList="nodownload"
            onPlay={onPlay} onTimeUpdate={onTime} onEnded={onEnded}
            onPause={() => { if (el.current) saveWatched(video.no, { t: el.current.currentTime }); }}
            onError={() => { if (el.current?.error) setFailed(true); }}
          />
          {!started && !failed && (
            <button type="button" className="lv-start" onClick={() => play(resume || undefined)}>
              <span className="lv-play"><PlayIcon /></span>
              <span className="lv-label">{resume ? `Continue at ${clock(resume)}` : video.gloss ? 'Watch the film' : 'Watch the lesson'}<i>{clock(video.sec)}</i></span>
            </button>
          )}
          {ended && (
            <div className="lv-end">
              <button type="button" onClick={() => play(0)}>↺ Watch again</button>
              {next && onNext && <button type="button" className="main" onClick={onNext}>Next: {next} →</button>}
            </div>
          )}
          {failed && <div className="lv-end"><p>The video could not load. Check your connection.</p><button type="button" onClick={() => { el.current?.load(); play(); }}>Try again</button></div>}
          {(mini || big) && (
            <button type="button" className="lv-x" aria-label={big ? 'Leave full screen' : 'Close the small player'}
              onClick={() => { if (big) setBig(false); else { el.current?.pause(); setMini(false); } }}>✕</button>
          )}
        </div>
      </div>
      {video.steps.length > 0 && (
        <div className={`lv-steps${video.gloss ? ' verbs' : ''}`} role="group" aria-label={video.gloss ? 'Verbs in the film' : 'Chapters of the video'}>
          {video.steps.map(([name, t], i) => (
            <button key={name} type="button" className={started && step === i ? 'on' : ''} onClick={() => play(t)}>
              {video.gloss ? <span><VerbName name={name} />{video.gloss[i]}</span> : name}<i>{clock(t)}</i>
            </button>
          ))}
        </div>
      )}
      <div className="lv-foot">
        {video.gloss
          ? <span>{video.steps.length > 0 && 'Tap a verb to jump to it in the film.'}</span>
          : <span>Tap <b className="lv-dot"><PlayIcon size={9} /></b> next to a sentence below to hear it in the video.</span>}
        <span className="lv-acts">
          {started && <button type="button" className="lv-turn" onClick={() => setBig(true)}>⛶ Full screen</button>}
          <button type="button" onClick={copy}>{copied ? '✓ Copied' : '🔗 Copy link'}</button>
        </span>
      </div>
    </section>
  );
}

/** The small ▶ in front of a sentence or table row. */
export function JumpButton({ at, onJump }: { at: number; onJump: (t: number) => void }) {
  return (
    <button type="button" className="lv-jump" onClick={() => onJump(at)} title={`Play in the video (${clock(at)})`} aria-label={`Play in the video at ${clock(at)}`}>
      <PlayIcon size={10} />
    </button>
  );
}

/** Which chapters have videos: always at the top, so they are easy to find again. */
export function VideoChapters({ chapters, active, onPick }: {
  chapters: { name: string; icon: string; count: number }[];
  active: string;
  onPick: (name: string) => void;
}) {
  return (
    <nav className="lv-chs" aria-label="Chapters with video lessons">
      <span>🎬 Videos</span>
      {chapters.map(c => (
        <button key={c.name} type="button" className={c.name === active ? 'on' : ''} aria-pressed={c.name === active} onClick={() => onPick(c.name)}>
          {c.icon} {c.name} <i>{c.count}</i>
        </button>
      ))}
    </nav>
  );
}

/** All videos of a chapter in one row. */
export function VideoRow({ videos, onPick }: { videos: Video[]; onPick: (v: Video) => void }) {
  const [seen] = useState(readWatched);
  const min = Math.round(videos.reduce((s, v) => s + v.sec, 0) / 60);
  return (
    <section className="lv-row" aria-label="Video lessons">
      <h3>🎬 Video lessons <span>{videos.length} videos · {min} min</span></h3>
      <div>
        {videos.map(v => {
          const w = seen[v.no];
          return (
            <button key={v.no} type="button" onClick={() => onPick(v)}>
              <span className="lv-thumb">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={posterSrc(v)} alt="" loading="lazy" width={320} height={180} />
                <i>{clock(v.sec)}</i>
                {w && <u style={{ width: `${w.done ? 100 : Math.min(100, (w.t / v.sec) * 100)}%` }} />}
              </span>
              <b>{w?.done ? '✓ ' : ''}{v.no} {v.title}</b>
            </button>
          );
        })}
      </div>
    </section>
  );
}
