'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { VocabCard } from '@/components/vocab/VocabCard';
import { useAuth } from '@/context/AuthContext';
import { useFavourites } from '@/hooks/useFavourites';
import { useMobileFilter, FilterToggleButton, MobileFilterDrawer } from '@/components/layout/MobileFilterDrawer';
import { warmUpVoices, warmUpEnglishVoice, speakAwait, stopAll } from '@/lib/cloudVoice';
import { getRate } from '@/lib/speechRates';
import { VOCAB_URL } from '@/lib/dataUrls';
import { SpeedControl } from '@/components/vocab/SpeedControl';
import { SoundscapeControl } from '@/components/vocab/SoundscapeControl';
import { soundscapeWithReading, useSoundscapePage } from '@/lib/soundscapePlayer';
import {
  LevelChips, GroupList, describeSelection, selectedLevels, selectionKey,
  readStoredSelection, storeSelection,
} from '@/components/vocab/GroupPicker';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/* Card pictures that are loaded and decoded ahead of time, so a new page shows its
   pictures at once instead of empty boxes that fill in a moment later. Only the most
   recent ones are kept. */
const pictureCache = new Map<string, { img: HTMLImageElement; ready: Promise<void> }>();
function preloadPicture(url: string): Promise<void> {
  const hit = pictureCache.get(url);
  if (hit) { pictureCache.delete(url); pictureCache.set(url, hit); return hit.ready; }
  const img = new Image();
  img.src = url;
  const ready = img.decode().catch(() => { /* a missing picture must never hold up paging */ });
  pictureCache.set(url, { img, ready });
  while (pictureCache.size > 40) pictureCache.delete(pictureCache.keys().next().value!);
  return ready;
}
/** Resolves when all the pictures are ready, or after maxMs at the latest */
function picturesReady(urls: string[], maxMs: number): Promise<void> {
  if (urls.length === 0) return Promise.resolve();
  return Promise.race([Promise.all(urls.map(preloadPicture)).then(() => {}), sleep(maxMs)]);
}

type Level = 'A1' | 'A2' | 'B1' | 'B2';

interface VocabEntry {
  w: string; t: string;
  ex?: string; exT?: string;
  de?: string; en?: string;
  img?: string;
  cat?: string; emoji?: string; level?: Level;
}

interface VocabCategory {
  id: string; emoji: string; title: string; level: Level;
  entries: { w: string; t: string; ex?: string; exT?: string; de?: string; en?: string; img?: string }[];
}

interface Props { level: Level; }

export function VocabClient({ level }: Props) {
  const { user } = useAuth();
  const { add, remove, has } = useFavourites(user?.uid ?? null);
  useSoundscapePage();

  const [allCategories, setAllCategories] = useState<VocabCategory[]>([]);
  const [loading, setLoading]             = useState(true);
  const [search, setSearch]               = useState('');
  // Selected groups (any level). Starts as every group of this page's level and is
  // remembered per page, together with the current page, on this device.
  const [sel, setSel]                     = useState<Set<string>>(new Set());
  const [hydrated, setHydrated]           = useState(false);
  const [page, setPage]                   = useState(0);
  const [perPage, setPerPage]             = useState(4);
  const [pageInput, setPageInput]         = useState('1');
  const [perInput, setPerInput]           = useState('4');
  const gridRef    = useRef<HTMLDivElement>(null);
  // Set on a page turn (with its direction): the new cards fade in
  const [turnDir, setTurnDir]             = useState<'next' | 'prev' | null>(null);
  const pageTurn    = useRef(0);                   // id of the latest page-turn request
  const pendingPage = useRef<number | null>(null); // page being turned to while its pictures load

  /* Mobile filter drawer + 1-card-per-page ── declared early so effectivePerPage
     is available before totalPages / safePage / slice computations below */
  const { filterOpen, setFilterOpen, isMobile } = useMobileFilter();

  /* Desktop TOC sidebar resize */
  const [tocWidth, setTocWidth] = useState(210);
  const [tocHidden, setTocHidden] = useState(true); // Hide filters by default (as requested)
  const tocDragRef = useRef<{ active: boolean; startX: number; startW: number }>({ active: false, startX: 0, startW: 210 });
  const effectivePerPage = isMobile ? 1 : perPage;

  /* TTS playlist state */
  const [isReading,    setIsReading]    = useState(false);
  const [isPaused,     setIsPaused]     = useState(false);
  const [readingIdx,   setReadingIdx]   = useState(-1);
  const [readingPhase, setReadingPhase] = useState<'word' | 'example' | null>(null);
  const [readingLang,  setReadingLang]  = useState<'de' | 'en'>('de'); // language currently being read → drives DE/EN highlight
  const stopRef         = useRef(false);
  const userPausedRef   = useRef(false);
  const playlistPaging  = useRef(false);   // true while playlist itself changes the page
  // Keep live refs so the async playlist always sees current values
  const poolRef    = useRef<VocabEntry[]>([]);
  const perPageRef = useRef(4);
  const pageRef    = useRef(0);

  /* ── NEW: Bilingual DE-EN reading state (completely separate from existing German playlist) ── */
  const [isBilingualReading, setIsBilingualReading] = useState(false);
  const bilingualStopRef = useRef(false);
  const bilingualReadingRef = useRef(false); // to prevent overlapping runs
  const [isBilingualPaused, setIsBilingualPaused] = useState(false);
  const bilingualPausedRef = useRef(false);

  useEffect(() => {
    warmUpVoices();        // German
    warmUpEnglishVoice();  // English for bilingual DE-EN reading
    fetch(VOCAB_URL)
      .then(r => r.json())
      .then((data: VocabCategory[]) => {
        setAllCategories(data);
        // Restore this page's saved groups and page; default: every group of this level
        const valid = new Set(data.map(c => c.id));
        const saved = readStoredSelection(`dl_vocab_sel_${level}`);
        const kept = saved ? saved.filter(id => valid.has(id)) : [];
        setSel(new Set(saved && (kept.length || saved.length === 0)
          ? kept
          : data.filter(c => c.level === level).map(c => c.id)));
        try {
          // Saved as the first card's position, so it works for 1 card/page (mobile) and 4 (desktop)
          const pos = parseInt(localStorage.getItem(`dl_vocab_pos_${level}`) ?? '', 10);
          const p = pos > 0 ? Math.floor(pos / perPageRef.current) : 0;
          if (p > 0) { setPage(p); setPageInput(String(p + 1)); }
        } catch { /* ignore */ }
        setHydrated(true);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [level]);

  /* Remember the selection for this level page (the position is saved further down) */
  useEffect(() => { if (hydrated) storeSelection(`dl_vocab_sel_${level}`, sel); }, [hydrated, sel, level]);

  const selKey    = useMemo(() => selectionKey(sel), [sel]);
  const selLabel  = useMemo(() => describeSelection(allCategories, sel), [allCategories, sel]);
  const selLevels = useMemo(() => selectedLevels(allCategories, sel), [allCategories, sel]);
  /* Is the selection exactly "every group of this page's level"? */
  const isDefaultSel = useMemo(() => {
    const own = allCategories.filter(c => c.level === level);
    return own.length > 0 && sel.size === own.length && own.every(c => sel.has(c.id));
  }, [allCategories, sel, level]);

  /* Flat array of the selected groups, in level and group order */
  const flat = useMemo<VocabEntry[]>(() => {
    const out: VocabEntry[] = [];
    allCategories.forEach(cat => {
      if (!sel.has(cat.id)) return;
      cat.entries.forEach(e =>
        out.push({ ...e, ex: e.ex ?? e.de, exT: e.exT ?? e.en, cat: cat.title, emoji: cat.emoji, level: cat.level })
      );
    });
    return out;
  }, [allCategories, sel]);

  /* Filtered pool — selected groups + search */
  const pool = useMemo<VocabEntry[]>(() => {
    let items = flat;
    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter(e => e.w.toLowerCase().includes(q) || e.t.toLowerCase().includes(q));
    }
    return items;
  }, [flat, search]);

  const totalPages = Math.max(1, Math.ceil(pool.length / effectivePerPage));
  const safePage   = Math.min(page, totalPages - 1);
  const slice      = pool.slice(safePage * effectivePerPage, safePage * effectivePerPage + effectivePerPage);

  // Keep live refs so the async playlist always sees current values
  useEffect(() => { poolRef.current    = pool;             }, [pool]);
  useEffect(() => { perPageRef.current = effectivePerPage; }, [effectivePerPage]);
  useEffect(() => { pageRef.current    = safePage;         }, [safePage]);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(`dl_vocab_pos_${level}`, String(safePage * effectivePerPage)); } catch { /* ignore */ }
  }, [hydrated, safePage, effectivePerPage, level]);

  /* Get the pictures of the neighbouring pages ready in the background, so turning the
     page (by hand or by the read-aloud playlist) shows them straight away */
  useEffect(() => {
    const pp = effectivePerPage;
    const t = setTimeout(() => {
      for (const p of [safePage + 1, safePage - 1, safePage + 2]) {
        if (p < 0 || p >= totalPages) continue;
        pool.slice(p * pp, p * pp + pp).forEach(e => { if (e.img) preloadPicture(e.img); });
      }
    }, 150);
    return () => clearTimeout(t);
  }, [pool, safePage, effectivePerPage, totalPages]);

  /* Back to the first page, without animation, dropping any page turn still in progress */
  const resetPage = () => {
    pageTurn.current++; pendingPage.current = null;
    setTurnDir(null); setPage(0); setPageInput('1');
  };

  /* Reset to page 0 when filter changes */
  const changeSel = (next: Set<string>) => { setSel(next); resetPage(); };
  const doSearch  = (q: string)   => { setSearch(q); resetPage(); };

  /* After a page turn, bring the top of the cards back into view just below the sticky
     bars, but only if it has scrolled out of sight above them. It never scrolls down:
     that was the small jump on every page turn. */
  const revealGrid = () => {
    const grid = gridRef.current;
    if (!grid) return;
    let barsBottom = 0;
    document.querySelectorAll<HTMLElement>('.mobile-topbar, .topbar, .filter-bar').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top < 200) barsBottom = Math.max(barsBottom, r.bottom);
    });
    const hidden = barsBottom + 8 - grid.getBoundingClientRect().top;
    if (hidden > 0 && window.scrollY > 0) {
      window.scrollTo({ top: Math.max(0, window.scrollY - hidden), behavior: 'smooth' });
    }
  };

  /* Turn to another page: wait briefly until its pictures are ready, so the new cards
     appear complete in one go, then let them fade in. */
  const showPage = (next: number) => {
    const target = Math.max(0, Math.min(totalPages - 1, next));
    const from = pendingPage.current ?? safePage;
    setPageInput(String(target + 1));
    if (target === from) return;
    const turn = ++pageTurn.current;
    pendingPage.current = target;
    const pp = effectivePerPage;
    const urls = pool.slice(target * pp, target * pp + pp).flatMap(e => (e.img ? [e.img] : []));
    picturesReady(urls, 400).then(() => {
      if (turn !== pageTurn.current) return; // a later click wins
      pendingPage.current = null;
      setTurnDir(target > from ? 'next' : 'prev');
      setPage(target);
      revealGrid();
    });
  };

  const goPage = (delta: number) => showPage((pendingPage.current ?? safePage) + delta);

  const jumpPage = () => {
    const n = parseInt(pageInput, 10);
    if (!isNaN(n)) showPage(n - 1);
  };

  const changePerPage = () => {
    const n = Math.max(1, Math.min(50, parseInt(perInput, 10) || 4));
    setPerPage(n); setPerInput(String(n)); resetPage();
  };

  /* Sidebar drag-to-resize */
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!tocDragRef.current.active) return;
      const { startX, startW } = tocDragRef.current;
      setTocWidth(Math.max(160, Math.min(400, startW + (e.clientX - startX))));
    };
    const onUp = () => {
      if (!tocDragRef.current.active) return;
      tocDragRef.current.active = false;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, []);

  /* Stop when filter/search changes — but NOT when the playlist itself changes page */
  useEffect(() => {
    if (isReading && !playlistPaging.current) {
      stopRef.current = true;
      userPausedRef.current = false;
      stopAll();
      setIsReading(false);
      setIsPaused(false);
      setReadingIdx(-1);
    }

    // Also stop the bilingual DE-EN reader when the filter/search changes.
    // Check the LIVE ref (not the isBilingualReading state) and keep that state
    // OUT of the dependency array below. If isBilingualReading were a dependency,
    // this effect would re-run the instant a read starts (false→true) and call
    // stopBilingual() on its own freshly-started utterance — which made the
    // "DE-EN speak" button silent. (Mirrors how the German playlist reads
    // isReading here without listing it as a dependency.)
    if (bilingualReadingRef.current) stopBilingual();

    playlistPaging.current = false;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey, search]);

  /** Skip entries that are pure grammatical gender abbreviations like "r/s", "r/e", "e/s" */
  const shouldSkip = (word: string) =>
    /^[rse]\/[rse]$/i.test(word.trim()) || word.toLowerCase().includes('r/s');

  /* ── Stop ────────────────────────────────────────────────────── */
  const stopPlaylist = useCallback(() => {
    stopRef.current = true;
    userPausedRef.current = false;
    stopAll();
    setIsReading(false);
    setIsPaused(false);
    setReadingIdx(-1);
    setReadingPhase(null);
  }, []);

  /* ── Pause / Resume ──────────────────────────────────────────── */
  const pausePlaylist = useCallback(() => {
    userPausedRef.current = true;
    setIsPaused(true);
    // Stop current playback — the runFrom loop will spin-wait until resumePlaylist() clears the flag.
    stopAll();
  }, []);

  const resumePlaylist = useCallback(() => {
    userPausedRef.current = false;
    setIsPaused(false);
    // No resume() call needed — the spin-wait in runFrom wakes up automatically.
  }, []);

  /* ── Core loop helper ────────────────────────────────────────── */
  const runFrom = useCallback(async (startIdx: number) => {
    const allCards = poolRef.current;
    const pp       = perPageRef.current;
    setReadingLang('de'); // German-only playlist always highlights the German side

    for (let i = startIdx; i < allCards.length; i++) {
      if (stopRef.current) break;
      const entry = allCards[i];
      if (shouldSkip(entry.w)) continue;

      const targetPage = Math.floor(i / pp);
      const localIdx   = i % pp;

      if (pageRef.current !== targetPage) {
        playlistPaging.current = true;
        setTurnDir(targetPage > pageRef.current ? 'next' : 'prev');
        setPage(targetPage);
        setPageInput(String(targetPage + 1));
        setReadingIdx(-1);
        setReadingPhase(null);   // clear stale highlight so the new page's card doesn't flash the old phase
        await sleep(600);
      }

      if (stopRef.current) break;
      setReadingIdx(localIdx);

      const card = document.querySelector(`[data-read-idx="${localIdx}"]`);
      if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); await sleep(350); }

      if (stopRef.current) break;
      // ── Speak the German word twice (yellow highlight on word) ──
      setReadingPhase('word');
      await speakAwait(entry.w, { lang: 'de', rate: getRate('deWord') });
      if (stopRef.current) break;
      while (userPausedRef.current && !stopRef.current) await sleep(80);
      if (stopRef.current) break;
      await sleep(650);
      await speakAwait(entry.w, { lang: 'de', rate: getRate('deWord') });
      if (stopRef.current) break;
      while (userPausedRef.current && !stopRef.current) await sleep(80);
      if (stopRef.current) break;
      await sleep(1000);

      const ex = entry.ex ?? entry.de;
      if (ex && !stopRef.current) {
        const exClean = ex;  // speechText.ts turns study notation into its spoken form
        // ── Speak the example phrase (yellow underline on example) ──
        setReadingPhase('example');
        await speakAwait(exClean, { lang: 'de', rate: getRate('deSentence') });
        if (stopRef.current) break;
        while (userPausedRef.current && !stopRef.current) await sleep(80);
        if (stopRef.current) break;
        await sleep(750);
        await speakAwait(exClean, { lang: 'de', rate: getRate('deSentence') });
        if (stopRef.current) break;
        while (userPausedRef.current && !stopRef.current) await sleep(80);
        if (stopRef.current) break;
      }

      setReadingPhase(null);
      await sleep(1300);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Play all (from beginning) ───────────────────────────────── */
  const togglePlaylist = useCallback(async () => {
    stopBilingual(); // ensure bilingual mode is stopped when starting German playlist
    if (isReading) { stopPlaylist(); return; }

    soundscapeWithReading();
    stopRef.current = false;
    setIsReading(true);

    await runFrom(0);

    if (!stopRef.current) { setIsReading(false); setIsPaused(false); setReadingIdx(-1); }
  }, [isReading, stopPlaylist, runFrom]);

  /* ── Start from a specific pool index ───────────────────────── */
  const startFromEntry = useCallback(async (globalIdx: number) => {
    soundscapeWithReading();
    stopBilingual(); // ensure no bilingual is running
    stopRef.current = true;
    userPausedRef.current = false;
    stopAll();
    setIsReading(false);
    setIsPaused(false);
    setReadingIdx(-1);

    await sleep(180);

    stopRef.current = false;
    setIsReading(true);

    await runFrom(globalIdx);

    if (!stopRef.current) { setIsReading(false); setIsPaused(false); setReadingIdx(-1); }
  }, [runFrom]);

  /* ═══════════════════════════════════════════════════════════════════════
     NEW FEATURE: Bilingual DE-EN Read Aloud (completely independent)
     - New button "DE-EN speak"
     - Immediately starts from the CURRENT page (respects active filters/search/category)
     - Uses two distinct high-quality voices (German + English)
     - For each vocab: (German word + English word) x2 , then (German phrase + English phrase) x2
     - Uses the existing yellow highlight + card glow while reading
     - Does NOT touch the existing German-only playlist system
  ═══════════════════════════════════════════════════════════════════════ */

  const stopBilingual = useCallback(() => {
    bilingualStopRef.current = true;
    bilingualPausedRef.current = false;
    bilingualReadingRef.current = false;
    stopAll();
    setIsBilingualReading(false);
    setIsBilingualPaused(false);
    setReadingIdx(-1);
    setReadingPhase(null);
  }, []);

  /* Pause / resume the DE-EN reader. Pause stops the current playback;
     the read loop spin-waits on bilingualPausedRef and continues from the
     next item on resume. */
  const pauseBilingual = useCallback(() => {
    bilingualPausedRef.current = true;
    setIsBilingualPaused(true);
    stopAll();
  }, []);
  const resumeBilingual = useCallback(() => {
    bilingualPausedRef.current = false;
    setIsBilingualPaused(false);
  }, []);

  const startBilingualReading = useCallback(async () => {
    if (bilingualReadingRef.current) return;
    soundscapeWithReading();   // before any waiting: phones only start sound straight from a tap

    // Stop German playlist cleanly
    stopPlaylist();
    await sleep(150);

    // Use live refs to get the *current* page and per-page (avoids stale closure)
    const currentPage = pageRef.current;
    const currentPP = perPageRef.current;
    const currentPool = poolRef.current;

    // Start from the first item of the CURRENT page in the filtered list
    let startIdx = currentPage * currentPP;

    if (startIdx >= currentPool.length) {
      startIdx = 0; // fallback to beginning if the current page is beyond the filtered results
    }

    if (startIdx >= currentPool.length) return; // nothing to read after fallback

    bilingualStopRef.current = false;
    bilingualPausedRef.current = false;
    bilingualReadingRef.current = true;
    setIsBilingualReading(true);
    setIsBilingualPaused(false);

    const items = poolRef.current;

    for (let i = startIdx; i < items.length; i++) {
      if (bilingualStopRef.current) break;

      const entry = items[i];
      const wordDE = entry.w || '';
      const wordEN = entry.t || '';
      const exDE = entry.de || entry.ex || '';
      const exEN = entry.en || entry.exT || '';

      if (!wordDE && !wordEN && !exDE && !exEN) continue;

      const localIdx = i % currentPP;

      // Make sure the view is on the correct page for this item
      const itemTargetPage = Math.floor(i / currentPP);
      if (pageRef.current !== itemTargetPage) {
        playlistPaging.current = true;
        setReadingIdx(-1);       // clear the outgoing card's highlight BEFORE the page swaps
        setReadingPhase(null);   // → fixes the micro-flash of the old phase on the next card (esp. mobile, 1 card/page)
        setTurnDir(itemTargetPage > pageRef.current ? 'next' : 'prev');
        setPage(itemTargetPage);
        setPageInput(String(itemTargetPage + 1));
        await sleep(350);
      }

      // --- WORD PAIR (twice) ---
      for (let rep = 0; rep < 2; rep++) {
        if (bilingualStopRef.current) break;

        // German word - highlight the German word
        if (wordDE) {
          setReadingIdx(localIdx);
          setReadingLang('de');
          setReadingPhase('word');
          await speakAwait(wordDE, { lang: 'de', rate: getRate('deWord') });
          if (bilingualStopRef.current) break;
          while (bilingualPausedRef.current && !bilingualStopRef.current) await sleep(80);
          if (bilingualStopRef.current) break;
          await sleep(160);
        }

        // English word - highlight the English translation
        if (wordEN && !bilingualStopRef.current) {
          setReadingIdx(localIdx);
          setReadingLang('en');
          setReadingPhase('word');
          await speakAwait(wordEN, { lang: 'en', rate: getRate('enWord') });
          if (bilingualStopRef.current) break;
          while (bilingualPausedRef.current && !bilingualStopRef.current) await sleep(80);
          if (bilingualStopRef.current) break;
          await sleep(200);
        }
      }

      if (bilingualStopRef.current) break;

      // --- EXAMPLE / PHRASE PAIR (twice) ---
      for (let rep = 0; rep < 2; rep++) {
        if (bilingualStopRef.current) break;

        // German example - highlight the German example
        if (exDE) {
          setReadingIdx(localIdx);
          setReadingLang('de');
          setReadingPhase('example');
          await speakAwait(exDE, { lang: 'de', rate: getRate('deSentence') });
          if (bilingualStopRef.current) break;
          while (bilingualPausedRef.current && !bilingualStopRef.current) await sleep(80);
          if (bilingualStopRef.current) break;
          await sleep(160);
        }

        // English example - highlight the English example
        if (exEN && !bilingualStopRef.current) {
          setReadingIdx(localIdx);
          setReadingLang('en');
          setReadingPhase('example');
          await speakAwait(exEN, { lang: 'en', rate: getRate('enSentence') });
          if (bilingualStopRef.current) break;
          while (bilingualPausedRef.current && !bilingualStopRef.current) await sleep(80);
          if (bilingualStopRef.current) break;
          await sleep(220);
        }
      }
    }

    // Cleanup
    bilingualReadingRef.current = false;
    setIsBilingualReading(false);
    setReadingIdx(-1);
    setReadingPhase(null);
    stopAll();
  }, [stopPlaylist]); // only stable dependency now; page info comes from refs at runtime

  if (loading) {
    return (
      <div style={{ padding: '28px 32px', background: 'var(--bg2)' }}>
        <div style={{ height: 40, background: 'var(--border)', borderRadius: 12, marginBottom: 18, width: 256, opacity: 0.5 }} />
        <div className="vocab-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} style={{ height: 220, background: 'var(--border)', borderRadius: 12, opacity: 0.4 }} />
          ))}
        </div>
      </div>
    );
  }

  /* ── Shared playback controls (used in both desktop bar and mobile row) ── */
  const playbackControls = (
    // on phones the buttons share the row with the filter button
    <div style={{ display: isMobile ? 'contents' : 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      {/* Existing German-only playlist (untouched) */}
      {!isReading ? (
        <button
          style={{ background: 'var(--bg)', border: '1px solid var(--blue-bd)', color: 'var(--blue)', padding: '5px 12px', borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, fontFamily: 'inherit', whiteSpace: 'nowrap' }}
          onClick={togglePlaylist} title="Alle Karten vorlesen (nur Deutsch)"
        >🔊 Read out loud</button>
      ) : (
        <>
          <button onClick={isPaused ? resumePlaylist : pausePlaylist}
            style={{ padding: '5px 12px', borderRadius: 7, fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', fontFamily: 'inherit', background: isPaused ? '#16a34a' : '#d97706', color: '#fff', display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
            {isPaused ? '▶ Weiter' : '⏸ Pause'}
          </button>
          <button onClick={stopPlaylist}
            style={{ padding: '5px 12px', borderRadius: 7, fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', fontFamily: 'inherit', background: 'var(--red)', color: '#fff', display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
            ⏹ Stop
          </button>
        </>
      )}

      {/* NEW: Separate DE-EN bilingual reader - does NOT interfere with the button above */}
      {!isBilingualReading ? (
        <button
          onClick={() => startBilingualReading()}
          style={{
            background: 'var(--bg)',
            border: '1px solid #16a34a',
            color: '#16a34a',
            padding: '5px 11px',
            borderRadius: 7,
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            fontFamily: 'inherit',
            whiteSpace: 'nowrap'
          }}
          title="Bilingual reading: German + English with two high-quality voices. Starts from the current page with yellow highlights."
        >
          🗣 DE-EN speak
        </button>
      ) : (
        <>
          <button
            onClick={isBilingualPaused ? resumeBilingual : pauseBilingual}
            style={{
              padding: '5px 12px',
              borderRadius: 7,
              fontSize: 12,
              fontWeight: 600,
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              background: isBilingualPaused ? '#16a34a' : '#d97706',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              whiteSpace: 'nowrap'
            }}
          >
            {isBilingualPaused ? '▶ Weiter' : '⏸ Pause'}
          </button>
          <button
            onClick={stopBilingual}
            style={{
              padding: '5px 12px',
              borderRadius: 7,
              fontSize: 12,
              fontWeight: 600,
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              background: '#dc2626',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              whiteSpace: 'nowrap'
            }}
          >
            ⏹ Stop DE-EN
          </button>
        </>
      )}

      {/* Reading speed for German/English words and sentences */}
      <SpeedControl />

      {/* Background sounds with their own volume */}
      <SoundscapeControl />
    </div>
  );

  /* ── Shared card grid + pager ── */
  const cardGrid = (
    <>
      <div ref={gridRef} className="vocab-grid-wrap">
        {slice.length > 0 ? (
          <div key={safePage} className={`vocab-grid${turnDir ? ` turn-${turnDir}` : ''}`}>
            {slice.map((entry, i) => (
              <div key={`${safePage}-${i}`} data-read-idx={i} style={{ display: 'flex', flexDirection: 'column' }}>
                <VocabCard
                  entry={entry}
                  onAddFavourite={e => add(e.w, e.t, e.ex)}
                  onRemoveFavourite={id => remove(id)}
                  isFavourite={has(entry.w ?? '')}
                  isActive={readingIdx === i}
                  readingPhase={readingIdx === i ? readingPhase : null}
                  readingLang={readingIdx === i ? readingLang : null}
                />
                <button
                  onClick={() => startFromEntry(safePage * effectivePerPage + i)}
                  title="Start reading from this card onwards"
                  style={{ padding: '5px 10px', marginTop: -2, border: '1px solid var(--blue-bd)', borderTop: 'none', borderRadius: '0 0 12px 12px', background: readingIdx === i && isReading ? 'var(--blue)' : 'rgba(239,246,255,0.85)', color: readingIdx === i && isReading ? '#fff' : 'var(--blue)', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', transition: 'all .15s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                >▶ Start from here</button>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '60px 40px', color: 'var(--muted)' }}>
            <svg width="38" height="38" viewBox="0 0 38 38" fill="none" stroke="var(--border2)" strokeWidth="1.5">
              <circle cx="16" cy="16" r="11"/><path d="M25 25l11 11"/>
            </svg>
            <h4 style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink2)', marginTop: 10, marginBottom: 3 }}>
              {sel.size === 0 ? 'Keine Gruppe ausgewählt' : 'Keine Wörter gefunden'}
            </h4>
            <p style={{ fontSize: 12 }}>
              {sel.size === 0 ? 'Wähle unter „Filter“ mindestens eine Gruppe.' : 'Anderen Suchbegriff versuchen'}
            </p>
          </div>
        )}
      </div>

      {/* Pager */}
      {slice.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '20px 24px 28px', flexWrap: 'wrap', borderTop: '1px solid var(--border)' }}>
          <button onClick={() => goPage(-1)} disabled={safePage === 0}
            style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: safePage === 0 ? 'var(--border2)' : 'var(--ink2)', borderRadius: 8, padding: '8px 18px', cursor: safePage === 0 ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, opacity: safePage === 0 ? 0.35 : 1 }}>←</button>

          <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, textAlign: 'center', lineHeight: 1.4 }}>
            {safePage + 1} / {totalPages}<br />
            <span style={{ fontSize: 10, fontWeight: 400 }}>{pool.length} Wörter</span>
          </span>

          <button onClick={() => goPage(1)} disabled={safePage >= totalPages - 1}
            style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: safePage >= totalPages - 1 ? 'var(--border2)' : 'var(--ink2)', borderRadius: 8, padding: '8px 18px', cursor: safePage >= totalPages - 1 ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, opacity: safePage >= totalPages - 1 ? 0.35 : 1 }}>→</button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: isMobile ? 0 : 8 }}>
            <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Seite</span>
            <input type="number" min={1} max={totalPages} value={pageInput}
              onChange={e => setPageInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && jumpPage()}
              style={{ width: 56, padding: '5px 8px', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12, background: 'var(--bg)', color: 'var(--ink)', textAlign: 'center', fontFamily: 'inherit' }} />
            <button onClick={jumpPage} style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--ink2)', borderRadius: 7, padding: '5px 10px', fontSize: 11.5, cursor: 'pointer', fontFamily: 'inherit' }}>Los</button>
          </div>

          {!isMobile && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 8 }}>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Karten/Seite</span>
              <input type="number" min={1} max={50} value={perInput}
                onChange={e => setPerInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && changePerPage()}
                style={{ width: 52, padding: '5px 8px', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12, background: 'var(--bg)', color: 'var(--ink)', textAlign: 'center', fontFamily: 'inherit' }} />
              <button onClick={changePerPage} style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--ink2)', borderRadius: 7, padding: '5px 10px', fontSize: 11.5, cursor: 'pointer', fontFamily: 'inherit' }}>OK</button>
            </div>
          )}
        </div>
      )}
    </>
  );

  return (
    <div>
      {/* ── Desktop: sticky top bar — title + word count + playback ── */}
      {!isMobile && (
        <div className="filter-bar" style={{ top: 51 }}>
          <span style={{ fontFamily: 'var(--font-lora, Lora), serif', fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
            Vokabeln {selLevels.length ? selLevels.join(' + ') : level}
          </span>
          <span style={{ fontSize: 11.5, color: 'var(--muted)', marginLeft: 6 }}>
            {pool.length} Wörter{!isDefaultSel ? ` · ${selLabel}` : ''}
          </span>

          <button
            onClick={() => setTocHidden(!tocHidden)}
            style={{
              marginLeft: 10,
              padding: '3px 8px',
              fontSize: 12,
              fontWeight: 600,
              border: '1px solid var(--border)',
              borderRadius: 6,
              background: 'var(--bg)',
              color: 'var(--ink2)',
              cursor: 'pointer',
              fontFamily: 'inherit',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              whiteSpace: 'nowrap'
            }}
            title={tocHidden ? 'Show category filters' : 'Hide category filters'}
          >
            {tocHidden ? '☰' : '⟨'} {tocHidden ? 'Show Filters' : 'Hide Filters'}
          </button>

          <div style={{ marginLeft: 'auto' }}>{playbackControls}</div>
        </div>
      )}

      {/* ── Mobile: section header + drawer + playback row ── */}
      {isMobile && (
        <>
          <div className="sec-head">
            <h3>Vokabeln {selLevels.length ? selLevels.join(' + ') : level}</h3>
            <p>{pool.length} Wörter{!isDefaultSel ? ` · ${selLabel}` : ''}{search ? ` · "${search}"` : ''}</p>
          </div>
          <MobileFilterDrawer open={filterOpen} onClose={() => setFilterOpen(false)} title="Vokabel-Filter">
            <div style={{ padding: '10px 14px 6px' }}>
              <div className="srchbox" style={{ width: '100%' }}>
                <span style={{ color: 'var(--muted)', fontSize: 13 }}>🔍</span>
                <input type="search" placeholder="Wort suchen…" value={search} onChange={e => doSearch(e.target.value)} />
              </div>
            </div>
            <div style={{ padding: '10px 14px 4px', fontSize: 9.5, fontWeight: 600, color: 'var(--muted)', letterSpacing: '.04em' }}>Niveaus und Gruppen</div>
            <div style={{ padding: '0 12px 12px' }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <LevelChips groups={allCategories} selected={sel} onChange={changeSel} />
              </div>
              <GroupList groups={allCategories} selected={sel} onChange={changeSel} />
              <button type="button" onClick={() => setFilterOpen(false)}
                style={{ width: '100%', marginTop: 12, padding: '11px 0', borderRadius: 10, background: 'var(--blue)', color: '#fff', border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                ✓ Fertig · {pool.length} Wörter
              </button>
            </div>
          </MobileFilterDrawer>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
            <FilterToggleButton onClick={() => setFilterOpen(true)} label="⚙ Filter" />
            {playbackControls}
          </div>
        </>
      )}

      {/* ── Main layout ── */}
      {isMobile ? (
        cardGrid
      ) : (
        /* Desktop: sidebar TOC + drag handle + cards — mirrors Grammatik layout */
        <div className="gram-layout">

          {!tocHidden && (
            <>
              {/* Left sidebar — same sticky behaviour as Grammatik gram-toc */}
              <aside className="gram-toc" style={{ width: tocWidth, flexShrink: 0, minWidth: 160, maxWidth: 400 }}>

                {/* Level badge */}
                <div style={{ padding: '12px 14px 10px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {(selLevels.length ? selLevels : [level]).map(l => (
                    <span key={l} className={`lvl lvl-${l.toLowerCase()}`}>{l}</span>
                  ))}
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>{pool.length} Wörter</span>
                </div>

                {/* Search */}
                <div style={{ padding: '10px 10px 8px', borderBottom: '1px solid var(--border)' }}>
                  <div className="srchbox" style={{ width: '100%' }}>
                    <span style={{ color: 'var(--muted)', fontSize: 12 }}>🔍</span>
                    <input type="search" placeholder="Suchen…" value={search}
                      onChange={e => doSearch(e.target.value)} style={{ fontSize: 12 }} />
                  </div>
                </div>

                {/* Levels + groups: tick any groups from any levels */}
                <div style={{ padding: '10px 10px 4px', display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <LevelChips groups={allCategories} selected={sel} onChange={changeSel} />
                  {!isDefaultSel && (
                    <button type="button" className="chip"
                      onClick={() => changeSel(new Set(allCategories.filter(c => c.level === level).map(c => c.id)))}
                      title={`Zurück zu allen Gruppen von ${level}`}>
                      ↺ Nur {level}
                    </button>
                  )}
                </div>
                <div style={{ padding: '6px 8px 12px' }}>
                  <GroupList groups={allCategories} selected={sel} onChange={changeSel} />
                </div>
              </aside>

              {/* Drag handle */}
              <div
                onMouseDown={e => {
                  e.preventDefault();
                  document.body.style.userSelect = 'none';
                  document.body.style.cursor = 'col-resize';
                  tocDragRef.current = { active: true, startX: e.clientX, startW: tocWidth };
                }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--blue-bd)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'var(--border)')}
                title="Drag to resize"
                style={{ width: 5, flexShrink: 0, cursor: 'col-resize', background: 'var(--border)', transition: 'background .15s', zIndex: 5 }}
              />
            </>
          )}

          {/* Right: cards */}
          <div className="gram-content" style={{ flex: 1, minWidth: 0 }}>
            {cardGrid}
          </div>
        </div>
      )}
    </div>
  );
}
