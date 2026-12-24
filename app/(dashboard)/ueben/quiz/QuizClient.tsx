'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useProgress } from '@/hooks/useProgress';
import { useGame } from '@/context/GamificationContext';
import { useT } from '@/context/LanguageContext';
import { warmUpVoices, speakDE } from '@/lib/cloudVoice';
import { getRate } from '@/lib/speechRates';
import { VOCAB_URL } from '@/lib/dataUrls';
import { shareScoreCard } from '@/lib/shareCard';
import { createChallenge, challengeUrl } from '@/lib/challenge';
import { useMobileFilter, FilterToggleButton, MobileFilterDrawer } from '@/components/layout/MobileFilterDrawer';
import {
  Level, LEVEL_COLOR, LevelChips, GroupList,
  describeSelection, selectedLevels, selectionKey, groupLabel,
} from '@/components/vocab/GroupPicker';

interface VocabEntry { w: string; t: string; }
interface VocabCategory { id: string; emoji: string; title: string; level: Level; entries: VocabEntry[]; }

interface Question { word: string; correct: string; options: string[]; catTitle: string; catEmoji: string; level: Level; }
interface Answer { word: string; correct: string; chosen: string; level: Level; }

/* One quiz run. Saved on the device after every step, so a reload, another page,
   or signing out never loses it: the quiz picks up at the same question. */
interface Run {
  selKey: string;          // selection the run was built from
  label: string;           // its human label (for share / challenge)
  questions: Question[];
  qIdx: number;
  selected: string | null; // answer picked for the current question
  score: number;
  history: Answer[];
  finished: boolean;
}

interface SavedQuiz {
  sel: string[];
  quizLength: '10' | 'all';
  adaptive: boolean;
  view: 'setup' | 'quiz';
  run: Run | null;
  /** Words already answered per selection: the next quiz continues with the rest */
  asked: Record<string, string[]>;
}

const SAVE_KEY = 'dl_vquiz_v1';
const MAX_ROUNDS = 6;   // remember the round progress of this many selections

const LEVEL_BG: Record<Level, string> = { A1: '#f0fdf4', A2: '#eff6ff', B1: '#faf5ff', B2: '#fffbeb' };
const LEVEL_BD: Record<Level, string> = { A1: '#bbf7d0', A2: '#bfdbfe', B1: '#e9d5ff', B2: '#fde68a' };

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

interface FlatEntry extends VocabEntry { level: Level; catId: string; catTitle: string; catEmoji: string; }
interface WeakMap { [de: string]: { misses: number; hits: number } }

/* Turn a chosen entry into a question with 3 different distractors drawn from the pool.
   Random sampling keeps "all words" quizzes over several levels fast; small or
   repetitive pools fall back to a full scan. */
function toQuestion(entry: FlatEntry, pool: FlatEntry[]): Question | null {
  const picks = new Set<string>();
  for (let tries = 0; picks.size < 3 && tries < 60; tries++) {
    const t = pool[Math.floor(Math.random() * pool.length)].t;
    if (t !== entry.t) picks.add(t);
  }
  if (picks.size < 3) {
    for (const e of shuffle(pool)) {
      if (picks.size >= 3) break;
      if (e.t !== entry.t) picks.add(e.t);
    }
  }
  if (picks.size < 3) return null;
  return {
    word: entry.w,
    correct: entry.t,
    options: shuffle([entry.t, ...picks]),
    catTitle: entry.catTitle,
    catEmoji: entry.catEmoji,
    level: entry.level,
  };
}

/* Questions for `count` of the candidate words; distractors come from the whole selection. */
function buildQuestions(candidates: FlatEntry[], pool: FlatEntry[], count: number): Question[] {
  if (pool.length < 4) return [];
  return shuffle(candidates).slice(0, count).map(e => toQuestion(e, pool)).filter(Boolean) as Question[];
}

/* Adaptive selection: seed ~40% of the set with the learner's weakest words
   (most net-misses first) from the whole selection, then fill the rest evenly
   across the levels present from the words not yet practised in this round. */
function buildQuestionsAdaptive(candidates: FlatEntry[], pool: FlatEntry[], count: number, weak: WeakMap): Question[] {
  if (pool.length < 4) return [];
  const net = (w: string) => (weak[w] ? weak[w].misses - weak[w].hits : -Infinity);
  const seen = new Set<string>();
  const weakEntries = pool
    .filter(e => weak[e.w] && weak[e.w].misses > 0 && !seen.has(e.w) && seen.add(e.w))
    .sort((a, b) => net(b.w) - net(a.w));
  const seed = weakEntries.slice(0, Math.min(weakEntries.length, Math.ceil(count * 0.4)));
  const seedKeys = new Set(seed.map(e => e.w));

  // Balanced round-robin fill across levels.
  const byLevel: Record<string, FlatEntry[]> = {};
  shuffle(candidates.filter(e => !seedKeys.has(e.w))).forEach(e => { (byLevel[e.level] ??= []).push(e); });
  const levels = Object.keys(byLevel);
  const fill: FlatEntry[] = [];
  let i = 0;
  while (fill.length < count - seed.length && levels.some(l => byLevel[l].length)) {
    const bucket = byLevel[levels[i % levels.length]];
    const item = bucket.shift();
    if (item) fill.push(item);
    i++;
  }
  return shuffle([...seed, ...fill]).slice(0, count).map(e => toQuestion(e, pool)).filter(Boolean) as Question[];
}

/* Record a practised word for a selection, keeping only the most recent selections */
function addAsked(prev: Record<string, string[]>, key: string, word: string): Record<string, string[]> {
  const list = prev[key] ?? [];
  if (list.includes(word)) return prev;
  const next: Record<string, string[]> = {};
  Object.keys(prev).filter(k => k !== key).slice(-(MAX_ROUNDS - 1)).forEach(k => { next[k] = prev[k]; });
  next[key] = [...list, word];
  return next;
}

function readSaved(): SavedQuiz | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<SavedQuiz>;
    const run = s.run;
    const runOk = !!run && Array.isArray(run.questions) && run.questions.length > 0
      && typeof run.qIdx === 'number' && Array.isArray(run.history);
    return {
      sel: Array.isArray(s.sel) ? s.sel.filter((x): x is string => typeof x === 'string') : [],
      quizLength: s.quizLength === 'all' ? 'all' : '10',
      adaptive: s.adaptive !== false,
      view: s.view === 'quiz' ? 'quiz' : 'setup',
      run: runOk ? { ...run, qIdx: Math.max(0, Math.min(run.qIdx, run.questions.length - 1)) } : null,
      asked: s.asked && typeof s.asked === 'object' ? s.asked : {},
    };
  } catch { return null; }
}

function speak(text: string) {
  speakDE(text, getRate('deWord'));
}

export function QuizClient() {
  const { user } = useAuth();
  const { trackQuiz } = useProgress(user?.uid ?? null);
  const { record, markPerfectQuiz, state: game } = useGame();
  const { t: tr } = useT();
  const { filterOpen, setFilterOpen, isMobile } = useMobileFilter();

  const [allCategories, setAllCategories] = useState<VocabCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [hydrated, setHydrated] = useState(false);       // saved state restored → start saving
  const [sel, setSel] = useState<Set<string>>(new Set()); // selected group ids (any levels)

  const [run, setRun]               = useState<Run | null>(null);
  const [view, setView]             = useState<'setup' | 'quiz'>('setup');
  const [asked, setAsked]           = useState<Record<string, string[]>>({});
  const [challengeBusy, setChallengeBusy] = useState(false);
  const [challengeLink, setChallengeLink] = useState('');
  const [quizLength, setQuizLength] = useState<'10' | 'all'>('10');  // 10 questions vs. all remaining words
  const [adaptive, setAdaptive]     = useState(true);                // adaptive selection (multi-level)
  const skipSpeak = useRef(false);  // don't read the word aloud when a saved quiz is restored on page load

  useEffect(() => { warmUpVoices(); }, []);

  /* Load the words, then restore the saved selection and quiz run */
  useEffect(() => {
    fetch(VOCAB_URL)
      .then(r => r.json())
      .then((data: VocabCategory[]) => {
        setAllCategories(data);
        const saved = readSaved();
        const valid = new Set(data.map(c => c.id));
        const kept = saved ? saved.sel.filter(id => valid.has(id)) : [];
        // First visit (or the saved groups no longer exist): every group of every level
        setSel(new Set(saved && (kept.length || saved.sel.length === 0) ? kept : data.map(c => c.id)));
        if (saved) {
          setQuizLength(saved.quizLength);
          setAdaptive(saved.adaptive);
          setAsked(saved.asked);
          if (saved.run) {
            setRun(saved.run);
            if (saved.view === 'quiz') { skipSpeak.current = true; setView('quiz'); }
          }
        }
        setHydrated(true);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  /* Save after every change (selection, options, each answer) */
  useEffect(() => {
    if (!hydrated) return;
    const data: SavedQuiz = { sel: Array.from(sel), quizLength, adaptive, view, run, asked };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ }
  }, [hydrated, sel, quizLength, adaptive, view, run, asked]);

  const pool = useMemo<FlatEntry[]>(() => {
    const out: FlatEntry[] = [];
    allCategories.forEach(cat => {
      if (!sel.has(cat.id)) return;
      cat.entries.forEach(e => out.push({ ...e, level: cat.level, catId: cat.id, catTitle: cat.title, catEmoji: cat.emoji }));
    });
    return out;
  }, [allCategories, sel]);

  const selKey    = useMemo(() => selectionKey(sel), [sel]);
  const selLabel  = useMemo(() => describeSelection(allCategories, sel), [allCategories, sel]);
  const selLevels = useMemo(() => selectedLevels(allCategories, sel), [allCategories, sel]);
  const selGroups = useMemo(() => allCategories.filter(c => sel.has(c.id)), [allCategories, sel]);

  /* Round progress: which words of this selection were already practised */
  const poolWords = useMemo(() => Array.from(new Set(pool.map(e => e.w))), [pool]);
  const askedSet  = useMemo(() => new Set(asked[selKey] ?? []), [asked, selKey]);
  const doneCount = useMemo(() => poolWords.filter(w => askedSet.has(w)).length, [poolWords, askedSet]);
  const remaining = useMemo(() => pool.filter(e => !askedSet.has(e.w)), [pool, askedSet]);
  // When every word was practised, the next quiz starts a new round over the whole selection
  const candidateCount = remaining.length > 0 ? remaining.length : pool.length;

  // Distinct CEFR levels represented in the current pool.
  const multiLevel = selLevels.length > 1;

  // How many questions: "10" → 10 (or fewer when fewer words are left); "all" → every remaining word.
  const questionCount = quizLength === 'all' ? candidateCount : Math.min(10, candidateCount);

  // Adaptive only applies when the pool spans more than one level.
  const useAdaptive = adaptive && multiLevel;

  const startQuiz = useCallback(() => {
    const weak = game.weakWords as unknown as WeakMap;
    const fresh = remaining.length === 0;
    const candidates = fresh ? pool : remaining;
    const count = quizLength === 'all' ? candidates.length : Math.min(10, candidates.length);
    const qs = useAdaptive
      ? buildQuestionsAdaptive(candidates, pool, count, weak)
      : buildQuestions(candidates, pool, count);
    if (!qs.length) return;
    if (fresh) setAsked(prev => ({ ...prev, [selKey]: [] }));
    setRun({ selKey, label: selLabel, questions: qs, qIdx: 0, selected: null, score: 0, history: [], finished: false });
    setView('quiz');
    setChallengeLink('');
  }, [game.weakWords, remaining, pool, quizLength, useAdaptive, selKey, selLabel]);

  const questions = run?.questions ?? [];
  const qIdx      = run?.qIdx ?? 0;
  const selected  = run?.selected ?? null;
  const score     = run?.score ?? 0;
  const history   = run?.history ?? [];
  const finished  = run?.finished ?? false;
  const inQuiz    = view === 'quiz' && !!run;
  const canAdvance = inQuiz && !finished && selected !== null;

  // Must be before any early return (Rules of Hooks)
  const current = questions[qIdx];

  const advanceQuestion = () => {
    if (!run) return;
    if (run.qIdx + 1 >= run.questions.length) {
      setRun({ ...run, finished: true });
      if (run.score === run.questions.length) markPerfectQuiz();
    } else {
      setRun({ ...run, qIdx: run.qIdx + 1, selected: null });
    }
  };

  useEffect(() => {
    if (!inQuiz || finished || !current) return;
    if (skipSpeak.current) { skipSpeak.current = false; return; }
    speak(current.word);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qIdx, inQuiz, finished, questions]);

  const choose = (opt: string) => {
    if (!run || run.selected !== null || run.finished || !current) return;
    const isCorrect = opt === current.correct;
    setRun({
      ...run,
      selected: opt,
      score: run.score + (isCorrect ? 1 : 0),
      history: [...run.history, { word: current.word, correct: current.correct, chosen: opt, level: current.level }],
    });
    setAsked(prev => addAsked(prev, run.selKey, current.word));
    trackQuiz(isCorrect);
    record({ type: 'quiz', correct: isCorrect, word: { de: current.word, en: current.correct } });
  };

  /* Keyboard shortcuts: 1-4 pick an option · Enter/Space advance. */
  useEffect(() => {
    if (!inQuiz || finished) return;
    const h = (e: KeyboardEvent) => {
      if (e.key >= '1' && e.key <= '4' && current && selected === null) {
        const i = Number(e.key) - 1;
        if (i < current.options.length) { e.preventDefault(); choose(current.options[i]); }
      } else if ((e.key === 'Enter' || e.key === ' ') && canAdvance) {
        e.preventDefault(); advanceQuestion();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inQuiz, finished, current, selected, canAdvance, run]);

  const runLabel = run?.label ?? selLabel;

  const createFriendChallenge = async () => {
    if (challengeBusy || !questions.length) return;
    setChallengeBusy(true);
    try {
      const runLevels = Array.from(new Set(questions.map(q => q.level)));
      const id = await createChallenge({
        creatorName: user?.displayName ?? user?.email?.split('@')[0] ?? 'Anonym',
        creatorScore: score,
        total: questions.length,
        level: runLevels.length === 1 ? runLevels[0] : 'Gemischt',
        category: runLabel,
        questions: questions.map(q => ({ word: q.word, correct: q.correct, options: q.options })),
      });
      const url = challengeUrl(id);
      setChallengeLink(url);
      const text = `Ich fordere dich zum Deutsch-Quiz-Duell heraus! Ich habe ${score}/${questions.length} erreicht. Schaffst du mehr? 🇩🇪⚔️`;
      const nav = navigator as Navigator & { share?: (d: { title: string; text: string; url: string }) => Promise<void> };
      if (nav.share) { try { await nav.share({ title: 'Quiz-Duell', text, url }); } catch { /* cancelled */ } }
      else { try { await navigator.clipboard.writeText(url); } catch { /* ignore */ } }
    } catch {
      setChallengeLink('error');
    } finally {
      setChallengeBusy(false);
    }
  };

  /* Changing the groups shows the setup screen; an unfinished quiz stays saved and can be resumed */
  const handleSelChange = useCallback((next: Set<string>) => {
    setSel(next);
    setView('setup');
  }, []);

  const resetRound = () => setAsked(prev => { const next = { ...prev }; delete next[selKey]; return next; });

  const pct = questions.length ? Math.round((qIdx / questions.length) * 100) : 0;
  const roundPct = poolWords.length ? Math.round((doneCount / poolWords.length) * 100) : 0;
  const unfinishedRun = run && !run.finished ? run : null;
  const singleGroup = selGroups.length === 1 ? selGroups[0] : null;
  const nextCount = Math.min(quizLength === 'all' ? Infinity : 10, candidateCount);

  /* Round progress bar (setup + results) */
  const roundProgress = poolWords.length > 0 && (
    <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 16px', marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 7 }}>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink2)' }}>
          🔁 {doneCount} / {poolWords.length} Wörter dieser Auswahl geübt
        </span>
        {doneCount > 0 && (
          <button type="button" onClick={resetRound} title="Alle Wörter dieser Auswahl wieder als neu zählen"
            style={{ fontSize: 11, color: 'var(--muted)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0, whiteSpace: 'nowrap' }}>
            Neu beginnen
          </button>
        )}
      </div>
      <div style={{ height: 6, borderRadius: 100, background: 'var(--border)', overflow: 'hidden' }}>
        <div style={{ height: '100%', borderRadius: 100, background: 'var(--green)', width: `${roundPct}%`, transition: 'width .4s ease' }} />
      </div>
      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
        {remaining.length > 0
          ? 'Jedes Quiz fragt die Wörter ab, die du noch nicht hattest. Der Stand bleibt auf diesem Gerät gespeichert, auch nach dem Abmelden.'
          : 'Alle Wörter geübt! Das nächste Quiz beginnt eine neue Runde.'}
      </div>
    </div>
  );

  /* Group list — shared between desktop sidebar and mobile drawer */
  const groupPicker = loading ? (
    <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 40 }}>
      <div style={{ width: 24, height: 24, border: '3px solid var(--border)', borderTopColor: 'var(--blue)', borderRadius: '50%', animation: 'spin .9s linear infinite' }} />
    </div>
  ) : (
    <GroupList groups={allCategories} selected={sel} onChange={handleSelChange} />
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: isMobile ? 'auto' : 'calc(100vh - 51px)', overflow: isMobile ? 'visible' : 'hidden' }}>

      {/* ── Filter bar ── */}
      <div className="ub-bar" style={{ position: 'static', flexShrink: 0 }}>
        {isMobile && (
          <FilterToggleButton onClick={() => setFilterOpen(true)} label="⚙ Gruppen" />
        )}
        <span className="fl-lbl">Level:</span>
        {!loading && <LevelChips groups={allCategories} selected={sel} onChange={handleSelChange} />}
        <span className="ub-note">{selGroups.length} Gruppen · {pool.length} Wörter</span>
      </div>

      {/* ── Layout: sidebar (desktop) + quiz pane ── */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '280px 1fr', flex: 1, minHeight: 0, overflow: isMobile ? 'visible' : 'hidden' }}>

        {/* Left sidebar — group picker (desktop only; mobile uses drawer) */}
        {!isMobile && (
          <aside style={{
            borderRight: '1px solid var(--border)',
            background: 'var(--bg2)',
            overflowY: 'auto',
            padding: '12px 10px',
            height: '100%',
          }}>
            {groupPicker}
          </aside>
        )}

        {/* Right pane — quiz */}
        <div style={{ overflowY: isMobile ? 'visible' : 'auto', height: isMobile ? 'auto' : '100%' }}>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 280 }}>
              <div style={{ width: 32, height: 32, border: '4px solid var(--border)', borderTopColor: 'var(--blue)', borderRadius: '50%', animation: 'spin .9s linear infinite' }} />
            </div>
          ) : !inQuiz ? (

            /* ── Setup / start screen ── */
            <div className="quiz-page" style={{ padding: '36px 40px', maxWidth: 560 }}>
              <div style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ fontSize: 42, lineHeight: 1 }}>
                  {singleGroup ? singleGroup.emoji : '🎯'}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ fontFamily: 'var(--font-lora)', fontSize: 20, fontWeight: 700, color: 'var(--ink)', margin: 0 }}>
                    {selLabel}
                  </h2>
                  {selLevels.length > 0 && (
                    <div style={{ marginTop: 6, display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      {selLevels.map(l => (
                        <span key={l} style={{
                          fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 100,
                          background: LEVEL_BG[l], color: LEVEL_COLOR[l], border: `1px solid ${LEVEL_BD[l]}`,
                        }}>{l}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Unfinished quiz → resume */}
              {unfinishedRun && (
                <div style={{ background: 'var(--amber-bg, #fffbeb)', border: '1px solid var(--amber-bd, #fde68a)', borderRadius: 14, padding: '14px 18px', marginBottom: 16 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', marginBottom: 3 }}>
                    ⏸ Unterbrochenes Quiz
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
                    {unfinishedRun.label} · Frage {unfinishedRun.qIdx + 1} / {unfinishedRun.questions.length} · ✓ {unfinishedRun.score}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" onClick={() => setView('quiz')}
                      style={{ flex: 1, padding: '10px 0', borderRadius: 10, background: 'var(--blue)', color: '#fff', border: 'none', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                      ▶ Fortsetzen
                    </button>
                    <button type="button" onClick={() => setRun(null)}
                      style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--bg)', color: 'var(--muted)', border: '1px solid var(--border)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                      Verwerfen
                    </button>
                  </div>
                </div>
              )}

              {/* Info card */}
              <div style={{ background: 'var(--blue-bg)', border: '1px solid var(--blue-bd)', borderRadius: 14, padding: '18px 22px', marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--blue)', marginBottom: 4 }}>
                  📋 {pool.length} {tr('quiz.pool')}
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {tr('quiz.inThisQuiz', { n: questionCount })}
                  {useAdaptive && ' · adaptiv'}
                </div>
              </div>

              {roundProgress}

              {/* Quiz options */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 24 }}>
                {/* Number of questions */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink2)' }}>{tr('quiz.numQuestions')}</span>
                  <div className="seg">
                    <button className={quizLength === '10' ? 'on' : ''} onClick={() => setQuizLength('10')} disabled={candidateCount <= 10}>
                      {tr('quiz.tenQuestions')}
                    </button>
                    <button className={quizLength === 'all' ? 'on' : ''} onClick={() => setQuizLength('all')}>
                      {tr('quiz.allQuestions', { n: candidateCount })}
                    </button>
                  </div>
                </div>

                {/* Adaptive difficulty (only meaningful across multiple levels) */}
                {multiLevel && (
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink2)' }}>{tr('quiz.adaptive')}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                        {tr('quiz.adaptiveHint', { levels: selLevels.join(', ') })}
                      </div>
                    </div>
                    <button
                      onClick={() => setAdaptive(a => !a)}
                      role="switch" aria-checked={adaptive}
                      style={{
                        flexShrink: 0, width: 46, height: 26, borderRadius: 100, border: 'none', cursor: 'pointer', position: 'relative',
                        background: adaptive ? 'var(--blue)' : 'var(--bg3)', transition: 'background .15s',
                      }}
                    >
                      <span style={{ position: 'absolute', top: 3, left: adaptive ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: 'var(--bg)', transition: 'left .15s', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
                    </button>
                  </div>
                )}
              </div>

              {/* Finished result (if returning to setup after quiz) */}
              {run?.finished && (
                <div style={{ background: 'var(--green-bg)', border: '1px solid var(--green-bd)', borderRadius: 12, padding: '14px 18px', marginBottom: 20 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--green)' }}>
                    Letztes Ergebnis: {run.score} / {run.questions.length} ✓
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={startQuiz}
                disabled={pool.length < 4}
                style={{
                  width: '100%', padding: '14px 0', borderRadius: 12,
                  background: pool.length < 4 ? 'var(--bg3)' : unfinishedRun ? 'var(--bg)' : 'var(--blue)',
                  color: pool.length < 4 ? 'var(--muted)' : unfinishedRun ? 'var(--blue)' : '#fff',
                  border: unfinishedRun && pool.length >= 4 ? '1.5px solid var(--blue)' : 'none',
                  fontSize: 15, fontWeight: 700,
                  cursor: pool.length < 4 ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit', transition: 'background .15s',
                  boxShadow: pool.length >= 4 && !unfinishedRun ? 'var(--sh-md)' : 'none',
                }}
              >
                {sel.size === 0 ? 'Wähle mindestens eine Gruppe'
                  : pool.length < 4 ? tr('quiz.tooFew')
                  : unfinishedRun ? '▶ Neues Quiz starten'
                  : tr('quiz.start')}
              </button>

            </div>

          ) : finished ? (

            /* ── Results screen ── */
            <div className="quiz-page" style={{ padding: '36px 40px', maxWidth: 560 }}>
              <div style={{ textAlign: 'center', background: 'var(--bg2)', borderRadius: 20, padding: '32px 24px', marginBottom: 20, border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 52, marginBottom: 10 }}>
                  {score >= questions.length * 0.9 ? '🏆' : score >= questions.length * 0.6 ? '👍' : '💪'}
                </div>
                <div style={{ fontFamily: 'var(--font-lora)', fontSize: 36, fontWeight: 800, color: 'var(--ink)', marginBottom: 4 }}>
                  {score} / {questions.length}
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>
                  {score === questions.length ? 'Perfekt! Alle Wörter richtig! 🎉' :
                   score >= questions.length * 0.8 ? 'Sehr gut! Fast perfekt.' :
                   score >= questions.length * 0.5 ? 'Gut gemacht! Weiter üben!' :
                   'Noch etwas üben — du schaffst das!'}
                </div>
                <div style={{ height: 8, borderRadius: 100, background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', borderRadius: 100, width: `${(score / questions.length) * 100}%`,
                    background: score >= questions.length * 0.8 ? 'var(--green)' : score >= questions.length * 0.5 ? 'var(--blue)' : 'var(--amber)',
                    transition: 'width 1s ease' }} />
                </div>
              </div>

              {run && run.selKey === selKey && roundProgress}

              {/* Keep going through the selection */}
              <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
                <button type="button" onClick={startQuiz} disabled={pool.length < 4}
                  style={{ flex: 1, padding: '13px 0', borderRadius: 12, background: 'var(--blue)', color: '#fff', border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                  {remaining.length > 0 ? `▶ Weiter: ${nextCount} neue Wörter` : '🔁 Neue Runde starten'}
                </button>
                <button type="button" onClick={() => setView('setup')} style={{ flex: 1, padding: '13px 0', borderRadius: 12, background: 'var(--bg2)', color: 'var(--ink2)', border: '1px solid var(--border)', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                  ⚙ Auswahl ändern
                </button>
              </div>

              {/* Answer review */}
              <div style={{ marginBottom: 20 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 10 }}>Ergebnisse</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {history.map((h, i) => (
                    <div key={i} style={{
                      display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px',
                      borderRadius: 10, fontSize: 13,
                      background: h.chosen === h.correct ? 'var(--green-bg)' : 'var(--red-bg)',
                      border: `1px solid ${h.chosen === h.correct ? 'var(--green-bd)' : 'var(--red-bd)'}`,
                    }}>
                      <span style={{ fontSize: 15 }}>{h.chosen === h.correct ? '✅' : '❌'}</span>
                      <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{h.word}</span>
                      <span style={{ color: 'var(--muted)', fontSize: 11 }}>→</span>
                      <span style={{ color: h.chosen === h.correct ? 'var(--green)' : 'var(--red)', fontWeight: 600 }}>{h.correct}</span>
                      {h.chosen !== h.correct && (
                        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--muted)', textDecoration: 'line-through' }}>{h.chosen}</span>
                      )}
                      <button type="button" onClick={() => speak(h.word)} title="Wort vorlesen"
                        style={{ marginLeft: h.chosen === h.correct ? 'auto' : 0, width: 24, height: 24, borderRadius: '50%', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--muted)', cursor: 'pointer', fontSize: 10, flexShrink: 0 }}>
                        🔊
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => shareScoreCard({ score, total: questions.length, title: `${runLabel} · Vokabel-Quiz` })}
                  style={{ flex: 1, padding: '12px 0', borderRadius: 12, background: 'var(--green)', color: '#fff', border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
                >
                  📤 Teilen
                </button>
                <button
                  type="button"
                  onClick={createFriendChallenge}
                  disabled={challengeBusy}
                  style={{ flex: 1, padding: '12px 0', borderRadius: 12, background: 'var(--b1)', color: '#fff', border: 'none', fontSize: 14, fontWeight: 700, cursor: challengeBusy ? 'wait' : 'pointer', fontFamily: 'inherit' }}
                >
                  {challengeBusy ? '⏳…' : '⚔️ Freund herausfordern'}
                </button>
              </div>
              {challengeLink && challengeLink !== 'error' && (
                <div style={{ marginTop: 10, background: 'var(--blue-bg)', border: '1px solid var(--blue-bd)', borderRadius: 10, padding: '10px 12px' }}>
                  <div style={{ fontSize: 11.5, color: 'var(--blue)', fontWeight: 600, marginBottom: 5 }}>⚔️ Herausforderungs-Link (kopiert):</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input readOnly value={challengeLink} onFocus={e => e.currentTarget.select()}
                      style={{ flex: 1, fontSize: 11.5, padding: '6px 8px', borderRadius: 7, border: '1px solid var(--blue-bd)', background: 'var(--bg)', color: 'var(--ink2)', fontFamily: 'inherit', minWidth: 0 }} />
                    <button onClick={() => navigator.clipboard?.writeText(challengeLink)} style={{ flexShrink: 0, padding: '6px 12px', borderRadius: 7, border: 'none', background: 'var(--blue)', color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Kopieren</button>
                  </div>
                </div>
              )}
              {challengeLink === 'error' && (
                <div style={{ marginTop: 10, fontSize: 12, color: 'var(--red)' }}>Herausforderung konnte nicht erstellt werden. Bist du angemeldet?</div>
              )}
            </div>

          ) : (

            /* ── Active quiz ── */
            <div className="quiz-page" style={{ padding: '28px 40px', maxWidth: 560 }}>
              {/* Progress */}
              <div style={{ marginBottom: 22 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', whiteSpace: 'nowrap' }}>Frage {qIdx + 1} / {questions.length}</span>
                    {current && (
                      <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 100, background: LEVEL_BG[current.level], color: LEVEL_COLOR[current.level], fontWeight: 700, border: `1px solid ${LEVEL_COLOR[current.level]}30`, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                        {current.catEmoji} {current.level} · {groupLabel(current.catTitle)}
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--green)', flexShrink: 0 }}>✓ {score}</span>
                </div>
                <div style={{ height: 6, borderRadius: 100, background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', borderRadius: 100, background: 'var(--blue)', transition: 'width .4s ease', width: `${pct}%` }} />
                </div>
              </div>

              {/* Question card */}
              {current && (
                <div>
                  <div style={{
                    background: 'var(--bg)',
                    border: `2px solid ${LEVEL_COLOR[current.level]}30`,
                    borderRadius: 20, padding: '40px 28px', textAlign: 'center',
                    marginBottom: 18, boxShadow: 'var(--sh-md)', position: 'relative',
                  }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: LEVEL_COLOR[current.level], textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 14 }}>
                      What does it mean in English?
                    </div>
                    <div style={{
                      fontFamily: 'var(--font-lora)', fontSize: 36, fontWeight: 800,
                      color: 'var(--ink)', letterSpacing: '-.5px', marginBottom: 12, lineHeight: 1.2, wordBreak: 'break-word',
                    }}>
                      {current.word}
                    </div>
                    <button
                      type="button"
                      onClick={() => speak(current.word)}
                      title="Vorlesen"
                      style={{
                        width: 36, height: 36, borderRadius: '50%',
                        border: '1.5px solid var(--blue-bd)', background: 'var(--blue-bg)',
                        color: 'var(--blue)', cursor: 'pointer', fontSize: 14,
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                        transition: 'all .15s',
                      }}
                    >🔊</button>
                  </div>

                  {/* Options */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    {current.options.map(opt => {
                      const isSelected = selected === opt;
                      const isCorrect = opt === current.correct;
                      const isWrong = selected !== null && isSelected && !isCorrect;
                      const isGreenHint = selected !== null && isCorrect;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => choose(opt)}
                          disabled={selected !== null}
                          style={{
                            padding: '14px 16px', borderRadius: 14, border: '2px solid',
                            fontSize: 13, fontWeight: 600, cursor: selected !== null ? 'default' : 'pointer',
                            fontFamily: 'inherit', transition: 'all .2s', textAlign: 'left', lineHeight: 1.4,
                            background: isGreenHint ? 'var(--green-bg)' : isWrong ? 'var(--red-bg)' : isSelected ? 'var(--blue-bg)' : 'var(--bg)',
                            borderColor: isGreenHint ? 'var(--green-bd)' : isWrong ? 'var(--red-bd)' : isSelected ? 'var(--blue)' : 'var(--border)',
                            color: isGreenHint ? 'var(--green)' : isWrong ? 'var(--red)' : isSelected ? 'var(--blue)' : 'var(--ink2)',
                            boxShadow: isGreenHint || isSelected ? 'var(--sh)' : 'none',
                            transform: isGreenHint ? 'scale(1.02)' : 'scale(1)',
                          }}
                        >
                          {isGreenHint ? '✓ ' : isWrong ? '✗ ' : ''}{opt}
                        </button>
                      );
                    })}
                  </div>

                  {/* Weiter / Pause */}
                  <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {canAdvance && (
                      <button
                        type="button"
                        onClick={advanceQuestion}
                        style={{
                          width: '100%', padding: '13px 0', borderRadius: 12,
                          background: 'var(--blue)', color: '#fff',
                          border: 'none', fontSize: 15, fontWeight: 700,
                          cursor: 'pointer', fontFamily: 'inherit',
                          boxShadow: 'var(--sh-md)', transition: 'background .15s',
                          animation: 'slide-up .18s ease both',
                        }}
                      >
                        {qIdx + 1 >= questions.length ? '🏁 Ergebnis ansehen' : 'Weiter →'}
                      </button>
                    )}
                    <div style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setView('setup')}
                        title="Das Quiz bleibt gespeichert und kann später fortgesetzt werden"
                        style={{ fontSize: 11.5, color: 'var(--muted)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
                      >
                        ⏸ Pause · später fortsetzen
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile group drawer */}
      {isMobile && (
        <MobileFilterDrawer open={filterOpen} onClose={() => setFilterOpen(false)} title="Quiz-Gruppen">
          <div style={{ padding: '10px 12px' }}>
            {!loading && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <LevelChips groups={allCategories} selected={sel} onChange={handleSelChange} />
              </div>
            )}
            {groupPicker}
            <button type="button" onClick={() => setFilterOpen(false)}
              style={{ width: '100%', marginTop: 12, padding: '11px 0', borderRadius: 10, background: 'var(--blue)', color: '#fff', border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
              ✓ Fertig · {pool.length} Wörter
            </button>
          </div>
        </MobileFilterDrawer>
      )}
    </div>
  );
}
