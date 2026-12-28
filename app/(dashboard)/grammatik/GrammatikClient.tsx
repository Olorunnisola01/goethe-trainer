'use client';

import { useState, useEffect, useRef } from 'react';
import { useMobileFilter, FilterToggleButton, MobileFilterDrawer } from '@/components/layout/MobileFilterDrawer';
import { GrammarBody, type GrammarSection } from '@/components/grammar/GrammarBody';
import { VideoChapters, VideoRow } from '@/components/grammar/LessonVideo';
import { PrefixFilms } from '@/components/grammar/PrefixFilms';
import { clock, lessonVideoOf, type LessonVideo } from '@/lib/lessonVideos';

/* ─── Chapter → level mapping (from index.html GRAM_CH_LEVELS) ─── */
const GRAM_CH_LEVELS: Record<string, 'A1' | 'A2' | 'B1' | 'B2'> = {
  Alphabet: 'A1', Nouns: 'A1', Articles: 'A1', Pronouns: 'A1',
  Adjectives: 'A2', Verbs: 'A2', Adverbs: 'A2', Prepositions: 'A2',
  Conjunctions: 'A2', 'Question Words': 'A1', Particles: 'B1',
  Numerals: 'A1', Interjections: 'A1', 'Sentence Structure': 'A2',
  'Final Devoicing': 'B1',
  'Konjunktiv II': 'B2',
  'Passiv': 'B2',
  'Nebensätze (Subordinate Clauses)': 'B2',
  'Partizipialkonstruktionen': 'B2',
  'Erweiterte Syntax & Konnektoren': 'B2',
  'Indirekte Rede & Konjunktiv I': 'B2',
  'Quick Reference & Study Guide': 'A1',
};

type Level = 'A1' | 'A2' | 'B1' | 'B2';

interface GrammarChapter {
  ch: string;
  icon: string;
  sections: GrammarSection[];
}

/** The lesson that also has the films on the 12 prefixes ("5.5-an" and so on in links). */
const PREFIX_LESSON = '5.5';
const lessonNo = (no: string) => no.split('-')[0];

/* ─── Section accordion ─── */
type Start = { no: string; t: number; key: number };

function GSection({ section, defaultOpen, start, next, onNext }: {
  section: GrammarSection;
  defaultOpen?: boolean;
  /** Open this section and play its video from here. */
  start?: Start;
  next?: LessonVideo;
  onNext?: () => void;
}) {
  const [open, setOpen] = useState(!!defaultOpen || !!start);
  const [seen, setSeen] = useState(start);
  if (start !== seen) { setSeen(start); if (start) setOpen(true); }
  const box = useRef<HTMLDivElement>(null);
  const video = lessonVideoOf(section.title);
  const own = start && start.no === video?.no ? start : undefined;   // otherwise it is for one of the prefix films
  useEffect(() => { if (own) box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [own]);
  return (
    <div ref={box} className={`gsec${open ? ' open' : ''}`}>
      <button className="gsec-hd" onClick={() => setOpen(o => !o)}>
        <span className="gsec-hd-t">{section.title}</span>
        {video && <span className="gsec-video">▶ {clock(video.sec)}{video.no === PREFIX_LESSON && ' + 14 films'}</span>}
        <svg className="gsec-chev" width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M2 4.5l4.5 4.5 4.5-4.5" />
        </svg>
      </button>
      {open && (
        <div className="gsec-body">
          <GrammarBody section={section} start={own} next={next && `${next.no} ${next.title}`} onNext={onNext} />
          {video?.no === PREFIX_LESSON && <PrefixFilms start={own ? undefined : start} />}
        </div>
      )}
    </div>
  );
}

export function GrammatikClient() {
  const [chapters, setChapters] = useState<GrammarChapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [levels, setLevels] = useState<Set<Level>>(new Set(['A1']));
  const [activeChapter, setActiveChapter] = useState<string>('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false); // Chapter list open by default
  const [start, setStart] = useState<Start | undefined>();
  const { filterOpen, setFilterOpen, isMobile } = useMobileFilter();
  const openVideo = (no: string, t = 0) => setStart(s => ({ no, t, key: (s?.key ?? 0) + 1 }));

  useEffect(() => {
    fetch('/data/grammar.json?v=5')
      .then(r => r.json())
      .then((data: GrammarChapter[]) => {
        setChapters(data);
        setLoading(false);
        // A link to a video lesson: /grammatik?lesson=3.4&t=95
        const q = new URLSearchParams(window.location.search);
        const lesson = q.get('lesson');
        const linked = lesson && data.find(ch => ch.sections.some(s => lessonVideoOf(s.title)?.no === lessonNo(lesson)));
        if (lesson && linked) {
          setLevels(new Set([GRAM_CH_LEVELS[linked.ch] ?? 'A1']));
          setActiveChapter(linked.ch);
          setStart({ no: lesson, t: Math.max(0, Number(q.get('t')) || 0), key: 1 });
          return;
        }
        // Auto-select first chapter
        const first = data.find(ch => levels.has(GRAM_CH_LEVELS[ch.ch] ?? 'A1'));
        if (first) setActiveChapter(first.ch);
      })
      .catch(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleLevel = (lv: Level) => {
    setLevels(prev => {
      const next = new Set(prev);
      if (next.has(lv) && next.size > 1) next.delete(lv);
      else next.add(lv);
      return next;
    });
  };

  const visible = chapters.filter(ch => levels.has(GRAM_CH_LEVELS[ch.ch] ?? 'A1'));

  // Auto-select first visible chapter when level changes
  useEffect(() => {
    if (!visible.find(ch => ch.ch === activeChapter) && visible.length > 0) {
      setActiveChapter(visible[0].ch);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levels]);

  const current = visible.find(ch => ch.ch === activeChapter);
  const videosOf = (ch?: GrammarChapter) => (ch?.sections ?? []).map(s => lessonVideoOf(s.title)).filter((v): v is LessonVideo => !!v);
  const videos = videosOf(current);
  const withVideos = visible.map(ch => ({ name: ch.ch, icon: ch.icon, count: videosOf(ch).length })).filter(c => c.count > 0);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 240 }}>
        <div style={{ width: 32, height: 32, border: '4px solid var(--border)', borderTopColor: 'var(--blue)', borderRadius: '50%', animation: 'spin .9s linear infinite' }} />
      </div>
    );
  }

  return (
    <>
      {/* Level filter bar */}
      <div className="filter-bar" style={{ top: 51 }}>
        <span className="fl-lbl">Level:</span>
        {(['A1', 'A2', 'B1', 'B2'] as Level[]).map(lv => (
          <button
            key={lv}
            className={`chip${levels.has(lv) ? ' on' : ''}`}
            onClick={() => toggleLevel(lv)}
          >
            <span className={`lvl lvl-${lv.toLowerCase()}`}>{lv}</span>
          </button>
        ))}
        <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 8 }}>
          {visible.length} Kapitel · Level: {[...levels].sort().join(' + ')}
        </span>
      </div>

      {/* Two-column layout */}
      <div className="gram-layout">
        {/* Left TOC sidebar — desktop only */}
        {!isMobile && !sidebarCollapsed && (
          <aside className="gram-toc">
            {visible.map((ch) => {
              const lv = GRAM_CH_LEVELS[ch.ch] ?? 'A1';
              return (
                <button
                  key={ch.ch}
                  className={`gtoc-it${ch.ch === activeChapter ? ' active' : ''}`}
                  onClick={() => setActiveChapter(ch.ch)}
                >
                  <span className={`lvl lvl-${lv.toLowerCase()}`} style={{ fontSize: 8, padding: '1px 4px' }}>{lv}</span>
                  <span>{ch.icon}</span>
                  <span>{ch.ch}</span>
                </button>
              );
            })}
          </aside>
        )}

        {/* Mobile drawer */}
        {isMobile && (
          <MobileFilterDrawer open={filterOpen} onClose={() => setFilterOpen(false)} title="Kapitel">
            {visible.map((ch) => {
              const lv = GRAM_CH_LEVELS[ch.ch] ?? 'A1';
              return (
                <button
                  key={ch.ch}
                  className={`gtoc-it${ch.ch === activeChapter ? ' active' : ''}`}
                  onClick={() => { setActiveChapter(ch.ch); setFilterOpen(false); }}
                >
                  <span className={`lvl lvl-${lv.toLowerCase()}`} style={{ fontSize: 8, padding: '1px 4px' }}>{lv}</span>
                  <span>{ch.icon}</span>
                  <span>{ch.ch}</span>
                </button>
              );
            })}
          </MobileFilterDrawer>
        )}

        {/* Right content area */}
        <div className="gram-content">
          {current ? (
            <div className="gch active">
              <div className="gch-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span>
                  {current.icon} {current.ch}
                  <span className={`lvl lvl-${(GRAM_CH_LEVELS[current.ch] ?? 'A1').toLowerCase()}`} style={{ marginLeft: 8 }}>
                    {GRAM_CH_LEVELS[current.ch] ?? 'A1'}
                  </span>
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {!isMobile && (
                    <button
                      onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                      style={{
                        padding: '3px 7px', fontSize: 12, fontWeight: 600,
                        border: '1px solid var(--border)', borderRadius: 6,
                        background: 'var(--bg)', color: 'var(--ink2)',
                        cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4
                      }}
                      title={sidebarCollapsed ? 'Show Filters' : 'Hide Filters'}
                    >
                      {sidebarCollapsed ? '☰' : '⟨'} {sidebarCollapsed ? 'Show Filters' : 'Hide Filters'}
                    </button>
                  )}
                  {isMobile && <FilterToggleButton onClick={() => setFilterOpen(true)} label="⚙ Kapitel" />}
                </div>
              </div>
              <div className="gch-sub">
                Level {GRAM_CH_LEVELS[current.ch] ?? 'A1'} · {current.sections.length} Abschnitte
              </div>
              {withVideos.length > 1 && <VideoChapters chapters={withVideos} active={current.ch} onPick={setActiveChapter} />}
              {videos.length > 1 && <VideoRow key={current.ch} videos={videos} onPick={v => openVideo(v.no)} />}
              {current.sections.map((sec, si) => {
                const video = lessonVideoOf(sec.title);
                const next = video && videos[videos.indexOf(video) + 1];
                return (
                  <GSection
                    key={sec.title} section={sec} defaultOpen={si === 0}
                    start={video && start && lessonNo(start.no) === video.no ? start : undefined}
                    next={next} onNext={next && (() => openVideo(next.no))}
                  />
                );
              })}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '60px 40px', color: 'var(--muted)' }}>
              Wähle ein Kapitel aus der Seitenleiste
            </div>
          )}
        </div>
      </div>
    </>
  );
}
