'use client';

import { useState, useEffect, useMemo, useCallback, useRef, type CSSProperties } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useProgress } from '@/hooks/useProgress';
import { useGame } from '@/context/GamificationContext';
import { useT } from '@/context/LanguageContext';
import { warmUpVoices, speakDE } from '@/lib/cloudVoice';
import { getRate } from '@/lib/speechRates';
import { VOCAB_URL } from '@/lib/dataUrls';
import { levelOf, loadChapter } from '@/lib/path';
import { loadRoad } from '@/lib/path/useRoad';
import { loadWordNotes, noteOf, type WordNotes } from '@/lib/wordNotes';
import { shareScoreCard } from '@/lib/shareCard';
import { createChallenge, challengeUrl } from '@/lib/challenge';
import { useMobileFilter, FilterToggleButton, MobileFilterDrawer } from '@/components/layout/MobileFilterDrawer';
import {
  Level, LevelChips, GroupList,
  describeSelection, selectedLevels, selectionKey, groupLabel,
} from '@/components/vocab/GroupPicker';
import { Icon, LevelTag, QuizProgress, ScoreRing } from '@/components/vocab/QuizParts';
import { WordNotePanel } from '@/components/vocab/WordNote';
import s from '@/components/vocab/quiz.module.css';

interface VocabEntry { w: string; t: string; de?: string; en?: string; img?: string; }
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
const CHAPTER_KEY = 'dl_vquiz_chapter';   // quiz about a chapter of the learning path: the learner's own quiz stays untouched
const NOTE_KEY = 'dl_vquiz_note';   // '1': the learner keeps the explanations open
const MAX_ROUNDS = 6;   // remember the round progress of this many selections

/** Length of the longest word: decides how large the headword can be on one line */
const longestWord = (text: string) => Math.max(8, text.length / 2.2, ...text.split(/\s+/).map(w => w.length));
/** Label without the emoji in front of it ("▶ Quiz starten") */
const plain = (label: string) => label.replace(/^[^\p{L}\p{N}]+/u, '');
const NO_QUESTIONS: Question[] = [];
const nf = (n: number) => n.toLocaleString('de-DE');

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

function readSaved(key: string): SavedQuiz | null {
  try {
    const raw = localStorage.getItem(key);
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

/** The words of one chapter of the learning path, as a single group */
async function chapterGroup(id: string): Promise<VocabCategory[]> {
  const road = await loadRoad(levelOf(id));
  const info = road.chapters.find(c => c.id === id);
  if (!info) throw new Error(`Unknown chapter ${id}`);
  const { words, lessons } = await loadChapter(road, id);
  const mine = Object.values(lessons).flat().flatMap(step => (step.k === 'words' ? step.w : []));
  return [{ id, emoji: info.icon, title: info.title.de, level: road.level as Level, entries: [...new Set(mine)].map(w => words[w]) }];
}

/** ?chapter=a1-04 (study plan): a quiz about the words of that chapter */
export function QuizClient() {
  const chapter = useSearchParams().get('chapter') ?? '';
  return <Quiz key={chapter} chapter={chapter} />;
}

function Quiz({ chapter }: { chapter: string }) {
  const saveKey = chapter ? CHAPTER_KEY : SAVE_KEY;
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
  const [notes, setNotes]           = useState<Record<string, WordNotes>>({});  // word explanations by level
  const [noteOpen, setNoteOpen]     = useState(false);
  const skipSpeak = useRef(false);  // don't read the word aloud when a saved quiz is restored on page load

  useEffect(() => { warmUpVoices(); }, []);

  /* Load the words, then restore the saved selection and quiz run */
  useEffect(() => {
    const groups: Promise<VocabCategory[]> = chapter ? chapterGroup(chapter) : fetch(VOCAB_URL).then(r => r.json());
    groups
      .then(data => {
        setAllCategories(data);
        const saved = readSaved(saveKey);
        const valid = new Set(data.map(c => c.id));
        const kept = saved ? saved.sel.filter(id => valid.has(id)) : [];
        // First visit (or the saved groups no longer exist): every group of every level
        setSel(new Set(saved && (kept.length || saved.sel.length === 0) ? kept : data.map(c => c.id)));
        if (saved) {
          setQuizLength(saved.quizLength);
          setAdaptive(saved.adaptive);
          setAsked(saved.asked);
          if (saved.run && (!chapter || kept.length)) {
            setRun(saved.run);
            if (saved.view === 'quiz') { skipSpeak.current = true; setView('quiz'); }
          }
        }
        try { setNoteOpen(localStorage.getItem(NOTE_KEY) === '1'); } catch { /* storage blocked */ }
        setHydrated(true);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [chapter, saveKey]);

  /* Save after every change (selection, options, each answer) */
  useEffect(() => {
    if (!hydrated) return;
    const data: SavedQuiz = { sel: Array.from(sel), quizLength, adaptive, view, run, asked };
    try { localStorage.setItem(saveKey, JSON.stringify(data)); } catch { /* storage full or blocked */ }
  }, [hydrated, saveKey, sel, quizLength, adaptive, view, run, asked]);

  const pool = useMemo<FlatEntry[]>(() => {
    const out: FlatEntry[] = [];
    allCategories.forEach(cat => {
      if (!sel.has(cat.id)) return;
      cat.entries.forEach(e => out.push({ ...e, level: cat.level, catId: cat.id, catTitle: cat.title, catEmoji: cat.emoji }));
    });
    return out;
  }, [allCategories, sel]);

  /* Card of every word, by word and meaning (saved quizzes store only the words) */
  const cards = useMemo(() => {
    const m = new Map<string, VocabEntry>();
    allCategories.forEach(c => c.entries.forEach(e => {
      m.set(`${e.w}|${e.t}`, e);
      if (!m.has(e.w)) m.set(e.w, e);
    }));
    return m;
  }, [allCategories]);
  const cardOf = useCallback((word: string, meaning: string) => cards.get(`${word}|${meaning}`) ?? cards.get(word), [cards]);
  const pictureOf = (word: string, meaning: string) => cardOf(word, meaning)?.img;

  /* Four pictures of the chosen groups for the start screen */
  const samples = useMemo(() => {
    const withImg = pool.filter(e => e.img);
    return Array.from(new Set([0.05, 0.3, 0.55, 0.8].map(p => withImg[Math.floor(p * withImg.length)]?.img))).filter((x): x is string => !!x);
  }, [pool]);

  const selKey    = useMemo(() => selectionKey(sel), [sel]);
  const selLabel  = useMemo(() => (chapter ? allCategories[0]?.title ?? '' : describeSelection(allCategories, sel)), [chapter, allCategories, sel]);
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

  const questions = run?.questions ?? NO_QUESTIONS;
  const qIdx      = run?.qIdx ?? 0;
  const selected  = run?.selected ?? null;
  const score     = run?.score ?? 0;
  const history   = run?.history ?? [];
  const finished  = run?.finished ?? false;
  const inQuiz    = view === 'quiz' && !!run;
  const canAdvance = inQuiz && !finished && selected !== null;

  // Must be before any early return (Rules of Hooks)
  const current = questions[qIdx];

  /* Load and decode the next two pictures early, so the next question appears complete */
  useEffect(() => {
    if (!inQuiz || finished) return;
    questions.slice(qIdx + 1, qIdx + 3).forEach(q => {
      const src = cardOf(q.word, q.correct)?.img;
      if (src) { const im = new Image(); im.src = src; im.decode().catch(() => {}); }
    });
  }, [inQuiz, finished, questions, qIdx, cardOf]);

  /* Explanations of the levels in this quiz, ready before the first answer */
  const quizLevels = useMemo(() => Array.from(new Set(questions.map(q => q.level))).join(), [questions]);
  useEffect(() => {
    if (!inQuiz || !quizLevels) return;
    let live = true;
    quizLevels.split(',').forEach(l => loadWordNotes(l).then(n => { if (live) setNotes(prev => (prev[l] === n ? prev : { ...prev, [l]: n })); }));
    return () => { live = false; };
  }, [inQuiz, quizLevels]);
  const note = current && selected !== null ? noteOf(notes[current.level], current.word, current.correct) : undefined;
  const showNote = (open: boolean) => {
    setNoteOpen(open);
    try { localStorage.setItem(NOTE_KEY, open ? '1' : '0'); } catch { /* storage blocked */ }
  };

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
      if ((e.target as HTMLElement | null)?.closest?.('[data-word-note]')) return;   // Enter and Space belong to the explanation there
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

  const roundPct = poolWords.length ? Math.round((doneCount / poolWords.length) * 100) : 0;
  const unfinishedRun = run && !run.finished ? run : null;
  const nextCount = Math.min(quizLength === 'all' ? Infinity : 10, candidateCount);

  /* Round progress (start screen + results) */
  const roundProgress = poolWords.length > 0 && (
    <div className={s.round}>
      <div>
        <span>{nf(doneCount)} von {nf(poolWords.length)} Wörtern geübt</span>
        {doneCount > 0 && (
          <button type="button" className={s.link} onClick={resetRound} title="Alle Wörter dieser Auswahl wieder als neu zählen">
            Neu beginnen
          </button>
        )}
      </div>
      <div className={s.bar}><i style={{ width: `${roundPct}%` }} /></div>
      <p>
        {remaining.length > 0
          ? 'Das nächste Quiz fragt nur neue Wörter ab. Dein Stand bleibt auf diesem Gerät gespeichert.'
          : 'Alle Wörter geübt! Das nächste Quiz beginnt eine neue Runde.'}
      </p>
    </div>
  );

  /* eslint-disable @next/next/no-img-element -- static export: pictures are small pre-sized WebP files */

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

      {/* ── Filter bar (a chapter quiz has nothing to choose) ── */}
      {!chapter && <div className="ub-bar" style={{ position: 'static', flexShrink: 0 }}>
        {isMobile && (
          <FilterToggleButton onClick={() => setFilterOpen(true)} label="⚙ Gruppen" />
        )}
        <span className="fl-lbl">Level:</span>
        {!loading && <LevelChips groups={allCategories} selected={sel} onChange={handleSelChange} />}
        <span className="ub-note">{selGroups.length} Gruppen · {pool.length} Wörter</span>
      </div>}

      {/* ── Layout: sidebar (desktop) + quiz pane ── */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile || chapter ? '1fr' : '280px 1fr', flex: 1, minHeight: 0, overflow: isMobile ? 'visible' : 'hidden' }}>

        {/* Left sidebar — group picker (desktop only; mobile uses drawer) */}
        {!isMobile && !chapter && (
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
        <div className={s.pane} style={{ overflowY: isMobile ? 'visible' : 'auto', height: isMobile ? 'auto' : '100%' }}>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 280 }}>
              <div style={{ width: 32, height: 32, border: '4px solid var(--border)', borderTopColor: 'var(--blue)', borderRadius: '50%', animation: 'spin .9s linear infinite' }} />
            </div>
          ) : !inQuiz ? (

            /* ── Start screen ── */
            <div className={s.wrap}>
              {unfinishedRun && (
                <section className={`${s.card} ${s.resume}`}>
                  <img className={s.thumb} src={pictureOf(unfinishedRun.questions[unfinishedRun.qIdx].word, unfinishedRun.questions[unfinishedRun.qIdx].correct)} alt="" />
                  <div>
                    <b>Unterbrochenes Quiz</b>
                    {unfinishedRun.label} · Frage {unfinishedRun.qIdx + 1} von {unfinishedRun.questions.length} · {unfinishedRun.score} richtig
                  </div>
                  <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => setView('quiz')}><Icon name="play" /> Fortsetzen</button>
                  <button type="button" className={s.btn} onClick={() => setRun(null)}>Verwerfen</button>
                </section>
              )}

              <section className={`${s.card} ${s.hero}`}>
                {samples.length === 4 && (
                  <div className={s.collage}>
                    {samples.map(src => <span key={src}><img src={src} alt="" /></span>)}
                  </div>
                )}
                <div className={s.intro}>
                  <p className={s.over}>Vokabel-Quiz</p>
                  <h1 className={s.title}>{selLabel}</h1>
                  {selGroups.length === 1 && <LevelTag level={selGroups[0].level} />}
                  <dl className={s.stats}>
                    <div><dt>Wörter</dt><dd>{nf(pool.length)}</dd></div>
                    <div><dt>noch offen</dt><dd>{nf(poolWords.length - doneCount)}</dd></div>
                    <div><dt>Fragen</dt><dd>{nf(questionCount)}</dd></div>
                  </dl>
                  {roundProgress}
                </div>
              </section>

              <section className={`${s.card} ${s.options}`}>
                <div>
                  <b>{plain(tr('quiz.numQuestions'))}</b>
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
                  <div>
                    <div className={s.optText}>
                      <b>{plain(tr('quiz.adaptive'))}</b>
                      <p>{tr('quiz.adaptiveHint', { levels: selLevels.join(', ') })}</p>
                    </div>
                    <button type="button" className={s.switch} onClick={() => setAdaptive(a => !a)} role="switch" aria-checked={adaptive} aria-label={plain(tr('quiz.adaptive'))} />
                  </div>
                )}
                {run?.finished && (
                  <div><b>Letztes Ergebnis</b><span className={s.score}><Icon name="check" /> {run.score} / {run.questions.length}</span></div>
                )}
              </section>

              <button type="button" className={`${s.btn} ${s.wide}${unfinishedRun ? '' : ` ${s.primary}`}`} onClick={startQuiz} disabled={pool.length < 4}>
                {pool.length >= 4 && <Icon name="play" />}
                {sel.size === 0 ? 'Wähle mindestens eine Gruppe'
                  : pool.length < 4 ? tr('quiz.tooFew')
                  : unfinishedRun ? 'Neues Quiz starten'
                  : plain(tr('quiz.start'))}
              </button>
            </div>

          ) : finished ? (

            /* ── Results screen ── */
            <div className={s.wrap}>
              <section className={`${s.card} ${s.result}`}>
                <ScoreRing score={score} total={questions.length} />
                <div className={s.verdict}>
                  <h2>
                    {score === questions.length ? 'Perfekt! Alles richtig!'
                      : score >= questions.length * 0.8 ? 'Sehr gut! Fast perfekt.'
                      : score >= questions.length * 0.5 ? 'Gut gemacht! Weiter üben!'
                      : 'Noch etwas üben, du schaffst das!'}
                  </h2>
                  <p>{runLabel}</p>
                  <dl className={`${s.stats} ${s.tally}`}>
                    <div className={s.good}><dt><Icon name="check" size={13} /> Richtig</dt><dd>{nf(score)}</dd></div>
                    <div className={score < questions.length ? s.bad : undefined}><dt><Icon name="cross" size={13} /> Falsch</dt><dd>{nf(questions.length - score)}</dd></div>
                    <div><dt>Fragen</dt><dd>{nf(questions.length)}</dd></div>
                  </dl>
                  <div className={s.row}>
                    <button type="button" className={`${s.btn} ${s.primary}`} onClick={startQuiz} disabled={pool.length < 4}>
                      {remaining.length > 0 ? `Weiter: ${nextCount} neue Wörter` : 'Neue Runde starten'} <Icon name="next" />
                    </button>
                    <button type="button" className={s.btn} onClick={() => setView('setup')}><Icon name="sliders" /> Auswahl ändern</button>
                  </div>
                </div>
              </section>

              {run && run.selKey === selKey && roundProgress}

              <section className={`${s.card} ${s.review}`}>
                <h2>Deine Antworten</h2>
                <ul>
                  {history.map((h, i) => {
                    const ok = h.chosen === h.correct;
                    return (
                      <li key={i}>
                        <span className={`${s.mark}${ok ? '' : ` ${s.no}`}`} title={ok ? 'Richtig' : 'Falsch'}><Icon name={ok ? 'check' : 'cross'} size={15} /></span>
                        <img className={s.thumb} src={pictureOf(h.word, h.correct)} alt="" loading="lazy" />
                        <span className={s.pair}><b lang="de">{h.word}</b>{h.correct}{!ok && <del>{h.chosen}</del>}</span>
                        <button type="button" className={s.sayS} onClick={() => speak(h.word)} title="Wort vorlesen"><Icon name="speaker" /></button>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <div className={s.row}>
                <button type="button" className={s.btn} onClick={() => shareScoreCard({ score, total: questions.length, title: `${runLabel} · Vokabel-Quiz` })}>
                  <Icon name="share" /> Ergebnis teilen
                </button>
                <button type="button" className={s.btn} onClick={createFriendChallenge} disabled={challengeBusy}>
                  <Icon name="friends" /> {challengeBusy ? 'Einen Moment …' : 'Freund herausfordern'}
                </button>
              </div>
              {challengeLink && challengeLink !== 'error' && (
                <div className={s.linkBox}>
                  <input readOnly value={challengeLink} onFocus={e => e.currentTarget.select()} aria-label="Link zur Herausforderung" />
                  <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => navigator.clipboard?.writeText(challengeLink)}>Kopieren</button>
                </div>
              )}
              {challengeLink === 'error' && (
                <p className={s.error}>Herausforderung konnte nicht erstellt werden. Bist du angemeldet?</p>
              )}
            </div>

          ) : (

            /* ── Active quiz ── */
            <div className={s.wrap}>
              <header className={s.top}>
                <button type="button" className={`${s.btn} ${s.pause}`} onClick={() => setView('setup')} title="Das Quiz bleibt gespeichert und kann später fortgesetzt werden">
                  <Icon name="pause" size={16} /> Pause
                </button>
                <QuizProgress total={questions.length} index={qIdx} results={history.map(h => h.chosen === h.correct)} />
                <span title="Frage">{qIdx + 1} / {questions.length}</span>
                <span className={s.score} title="Richtige Antworten"><Icon name="check" size={17} />{score}</span>
              </header>

              {current && (
                <section className={`${s.card} ${s.question}`}>
                  <div className={s.stage}>
                    <div className={s.photo}>
                      {/* Drawn together with the question: the picture was loaded during the question before */}
                      <img key={qIdx} src={pictureOf(current.word, current.correct)} alt="" decoding="sync" />
                      <button type="button" className={s.say} onClick={() => speak(current.word)} title="Vorlesen" aria-label="Wort vorlesen"><Icon name="speaker" size={23} /></button>
                    </div>
                    <div className={s.headword}>
                      <h1 className={s.word} lang="de" style={{ '--len': longestWord(current.word) } as CSSProperties}>{current.word}</h1>
                      <LevelTag level={current.level} text={groupLabel(current.catTitle)} />
                    </div>
                  </div>

                  <div className={s.answers}>
                    <h2 className={s.ask}>What does it mean in English?</h2>
                    <div className={s.opts}>
                      {current.options.map((opt, i) => {
                        const state = selected === null ? '' : opt === current.correct ? s.right : opt === selected ? s.wrong : '';
                        return (
                          <button key={opt} type="button" className={`${s.opt} ${state}`} onClick={() => choose(opt)} disabled={selected !== null}>
                            <kbd>{i + 1}</kbd>
                            <span>{opt}</span>
                            {state && <Icon name={state === s.right ? 'check' : 'cross'} size={20} />}
                          </button>
                        );
                      })}
                    </div>
                    <div className={s.foot}>
                      <p className={s.note} aria-live="polite">
                        {selected === null ? <span className={s.keys}>Press 1 to 4 to answer.</span>
                          : selected === current.correct ? <span className={s.good}>Correct!</span>
                          : <><span className={s.bad}>Not quite.</span> It means <b>{current.correct}</b>.</>}
                      </p>
                      <button type="button" className={`${s.btn} ${s.primary}`} onClick={advanceQuestion} disabled={!canAdvance}>
                        {qIdx + 1 >= questions.length ? 'Ergebnis ansehen' : 'Weiter'} <Icon name="next" />
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {/* The word explained: folded, below the picture, the question and the answers */}
              {current && note && (
                <WordNotePanel
                  key={qIdx} word={current.word} note={note}
                  de={cardOf(current.word, current.correct)?.de} en={cardOf(current.word, current.correct)?.en}
                  open={noteOpen} onToggle={showNote} onSpeak={text => speakDE(text, getRate('deSentence'))}
                >
                  <button type="button" className={`${s.btn} ${s.noteNext}`} onClick={advanceQuestion}>
                    {qIdx + 1 >= questions.length ? 'Ergebnis ansehen' : 'Weiter'} <Icon name="next" />
                  </button>
                </WordNotePanel>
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
              Fertig · {pool.length} Wörter
            </button>
          </div>
        </MobileFilterDrawer>
      )}
    </div>
  );
}
