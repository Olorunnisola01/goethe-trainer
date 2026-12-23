/* Builds the learning path ("Lernpfad") of a level from its curriculum and the
   site's data files. Runs before `npm run dev` and `npm run build`; by hand:
     node scripts/build-path.mjs

   In:   scripts/path/<level>.json   the hand-made plan: chapters, themed word
                                     lessons, grammar topics, dialogues, stories…
         public/data/*.json          the material itself
   Out:  lib/path/<level>.json             the roadmap (chapters, lessons, titles)
         public/data/path/<level>-NN.json  everything the lessons of chapter NN need

   The build stops when a word, phrase set, dialogue, story, reading text, writing
   task, speaking task, listening exam or verb of the level is missing from the
   plan or used twice, so the path always covers the whole level. */

import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = f => JSON.parse(readFileSync(path.join(ROOT, 'public/data', f), 'utf8'));

/* ── Small helpers ─────────────────────────────────────────────────────── */
/** Seeded random numbers: the same input always builds the same files. */
function rng(seed) {
  let s = [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const plain = s => s.replace(/\*+/g, '');

/** Every id of `have` is used exactly once in `used`, or the build stops. */
function mustCover(what, have, used) {
  const seen = new Set(), twice = [], unknown = [];
  const all = new Set(have);
  for (const id of used) { if (seen.has(id)) twice.push(id); if (!all.has(id)) unknown.push(id); seen.add(id); }
  const missing = have.filter(id => !seen.has(id));
  if (twice.length || unknown.length || missing.length) {
    throw new Error(`Learning path: ${what}\n  not in the plan: ${missing.join(' | ') || '-'}\n  twice: ${twice.join(' | ') || '-'}\n  not in the data: ${unknown.join(' | ') || '-'}`);
  }
}

/* ── Voices: who speaks with the female, who with the male voice ───────── */
const WOMEN = new Set(['Frau', 'Mutter', 'Mama', 'Kind', 'Anna', 'Sara', 'Maria', 'Lisa', 'Mia', 'Nina', 'Luisa', 'Karin', 'Lena', 'Eva', 'Julia', 'Emma', 'Servicekraft']);
const isWoman = name => WOMEN.has(name.split(' ')[0]) || /in$/.test(name.split(' ')[0]);
/** Two different voices for the first two speakers, by gender where possible */
function voices(names) {
  const [a, b] = [...new Set(names)];
  const va = isWoman(a) ? 'f' : 'm';
  const vb = b === undefined ? va : isWoman(b) === isWoman(a) ? (va === 'f' ? 'm' : 'f') : isWoman(b) ? 'f' : 'm';
  return name => (name === b ? vb : name === a ? va : isWoman(name) ? 'f' : 'm');
}
const LABEL = /(^|[.!?…]\s+)((?:Mann|Frau|Kind|Mutter|Vater|Anna|Tom|Kunde|Kundin|Kellner|Gast|Arzt|Patient|Student|Lehrer|Schüler|Bäcker|Tourist|Polizist|Verkäufer|Sekretärin|Rezeptionist|Bibliothekarin)(?:in)?(?: am Schalter| an der Kasse| [AB])?):\s/gu;
/** "Mann: … Frau: …" → one line per speaker, so each is read by their own voice */
function turns(script) {
  const marks = [...script.matchAll(LABEL)];
  if (!marks.length) return [{ v: 'f', de: script }];
  const voice = voices(marks.map(m => m[2]));
  const out = [];
  const before = script.slice(0, marks[0].index + marks[0][1].length).trim();
  if (before) out.push({ v: 'f', de: before });
  marks.forEach((m, i) => {
    const text = script.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index + marks[i + 1][1].length : undefined);
    const line = { who: m[2], v: voice(m[2]), de: text.trim() };
    // "... Gespräch zwei." after a line belongs to the announcer
    const next = line.de.match(/^(.*?)\s*\.\.\.\s*(Gespräch \p{L}+\.)$/u);
    if (next) { line.de = next[1]; out.push(line, { v: 'f', de: next[2] }); } else out.push(line);
  });
  return out;
}
/** A story as paragraphs of sentences */
const sentences = text => text.split(/\n\n+/).map(p => p.replace(/\n/g, ' ').split(/(?<=[.!?…][“”"']?)\s+(?=[„"“'\p{Lu}\d])/u));

/* ── Verb questions, made from the conjugation tables ──────────────────── */
const PRONOUN = { ich: 'ich', du: 'du', 'er/sie/es': 'er', wir: 'wir', ihr: 'ihr', 'sie/Sie': 'sie' };
const TENSE = { present: 'Präsens', praeteritum: 'Präteritum', perfekt: 'Perfekt' };
/** Verbs that are only used with "es" or a thing, never "ich regne" */
const ONLY_IT = new Set(['regnen', 'dauern', 'passieren', 'kosten', 'fließen', 'schmelzen', 'schmecken', 'schmerzen', 'scheinen', 'reichen', 'erscheinen']);
const GAP = '_____';

function verbQuestion(verb, tense, person, bank, rand) {
  const forms = verb[tense];
  const form = forms[person];
  const words = form.split(' ');
  const wordRe = w => new RegExp(`(^|[^\\p{L}])(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}])`, 'iu');
  let q = null, pick = f => f;

  const source = bank.find(b => b.verb === verb.verb && b.tense === TENSE[tense] && b.person === person && b.sentence
    && !(person === 'sie/Sie' && /^(Die Familie|Das|Der)\b/.test(b.sentence)));
  if (source) {
    const s = source.sentence;
    if (wordRe(form).test(s)) q = s.replace(wordRe(form), `$1${GAP}`);
    else if (words.length > 1 && wordRe(words[0]).test(s)) {
      const rest = words.slice(1).join(' ');
      const cut = s.replace(wordRe(words[0]), `$1${GAP}`);
      if (tense === 'perfekt') {
        if (wordRe(rest).test(cut)) { q = cut.replace(wordRe(rest), `$1${GAP}`); pick = f => f.replace(' ', ' … '); }
      } else if (wordRe(rest).test(cut)) { q = cut; pick = f => f.split(' ')[0]; }   // "Ich _____ um sechs auf."
    }
  }
  if (!q) q = ONLY_IT.has(verb.verb) ? `Es ${GAP}.` : `${PRONOUN[person][0].toUpperCase()}${PRONOUN[person].slice(1)} ${GAP}.`;

  const right = pick(form);
  const others = new Set(Object.values(forms).map(pick));
  if (tense === 'perfekt') {
    const swap = { habe: 'bin', hast: 'bist', hat: 'ist', haben: 'sind', habt: 'seid', bin: 'habe', bist: 'hast', ist: 'hat', sind: 'haben', seid: 'habt' };
    const [aux, ...part] = form.split(' ');
    if (swap[aux]) others.add(pick([swap[aux], ...part].join(' ')));
  }
  others.delete(right);
  // "Sie ___ ein Haus" can be she or they: never offer the other one as a wrong answer
  if (/(^|[^\p{L}])sie(?=$|[^\p{L}])/iu.test(q)) {
    if (person === 'sie/Sie') others.delete(pick(forms['er/sie/es']));
    if (person === 'er/sie/es') others.delete(pick(forms['sie/Sie']));
  }
  const o = shuffle([right, ...shuffle([...others], rand).slice(0, 3)], rand);
  return { q, o, a: o.indexOf(right), s: `${verb.verb} (${verb.meaning}) · ${TENSE[tense]}`, e: `${PRONOUN[person]} ${form}`, t: 'verb' };
}

function verbQuestions(verbs, n, tense, bank, rand) {
  const out = [];
  for (const v of verbs) {
    const people = ONLY_IT.has(v.verb) ? ['er/sie/es'] : Object.keys(PRONOUN);
    // Prefer people who have a real example sentence
    const has = p => bank.some(b => b.verb === v.verb && b.tense === TENSE[tense] && b.person === p && b.sentence);
    const order = shuffle(people, rand).sort((a, b) => Number(has(b)) - Number(has(a)));
    for (const p of order.slice(0, n)) out.push(verbQuestion(v, tense, p, bank, rand));
  }
  return shuffle(out, rand);
}

/** Tense drills that belong to a grammar section */
const DRILLS = {
  '5.3': ['present', ['sein', 'haben', 'werden'], 2],
  '5.1': ['present', ['machen', 'wohnen', 'lernen', 'arbeiten', 'spielen'], 1],
  '5.2': ['present', ['essen', 'lesen', 'sehen', 'sprechen', 'fahren', 'schlafen', 'nehmen', 'geben'], 1],
  '5.4': ['present', ['können', 'müssen', 'wollen', 'sollen', 'dürfen', 'mögen'], 1],
  '5.5': ['present', ['aufstehen', 'einkaufen', 'anrufen', 'fernsehen', 'mitkommen', 'einladen'], 1],
  '3.3': ['present', ['sich waschen', 'sich anziehen', 'sich freuen', 'sich vorstellen', 'sich setzen'], 1],
  '5.6': ['perfekt', ['machen', 'gehen', 'kommen', 'essen', 'fahren', 'kaufen', 'sehen', 'spielen'], 1],
  '5.7': ['praeteritum', ['sein', 'haben', 'können', 'müssen', 'wollen'], 2],
  '21.C': ['perfekt', ['trinken', 'schreiben', 'lesen', 'arbeiten', 'schlafen', 'bleiben', 'finden', 'nehmen', 'fliegen', 'lernen'], 1],
};

/** der, die or das? and ein or eine? — made from nouns the learner has met */
function articleQuestions(words, n, kind, rand) {
  const nouns = words.filter(e => /^(der|die|das) \p{Lu}[\p{L}-]+$/u.test(e.w));
  const byArt = ['der', 'die', 'das'].map(a => shuffle(nouns.filter(e => e.w.startsWith(a)), rand));
  const out = [];
  for (let i = 0; out.length < n && i < n * 4; i++) {
    const e = byArt[i % 3].pop();
    if (!e) continue;
    const [art, noun] = e.w.split(' ');
    if (kind === 'ein') {
      if (e.en.startsWith('the ') && /s$/.test(e.en)) continue;
      out.push({ q: `ein or eine? ___ ${noun}`, o: ['ein', 'eine'], a: art === 'die' ? 1 : 0, e: `${e.w} → ${art === 'die' ? 'eine' : 'ein'} ${noun} (${e.en})`, t: 'grammar' });
    } else out.push({ q: `der, die or das? ___ ${noun}`, o: ['der', 'die', 'das'], a: ['der', 'die', 'das'].indexOf(art), e: `${e.w} = ${e.en}`, t: 'grammar' });
  }
  return shuffle(out, rand);
}

/** Questions the text match would put in the wrong place: pattern → grammar section */
const PINS = [
  [/pronoun.*(accusative|dative)|(accusative|dative) form of '(ich|du|er|sie|es|wir|ihr|Sie)'/i, q => (/dative/i.test(q) ? '5.12' : '7.1')],
  [/article.*(accusative|dative|genitive|'of t)|(plural nouns in dative)/i, () => '1.3'],
  [/form of '(sein|haben|werden)'/i, () => '5.3'],
  [/imperative/i, () => '5.8'],
  [/\b(ob|dass|wenn|weil|als)' (correctly|mean)|uses '(ob|dass|weil|als|wenn)'|subordinate clause/i, () => '8.2'],
  [/___ ist sehr groß/, () => '3.1'],
  [/mit ___ Hund|mit ___ Bus/, () => '7.2'],
  [/'?(stattdessen|deswegen)'?/i, () => '6.3'],
  [/'(bereits|schon)'/i, () => '6.1'],
  [/say '\d+' in German|What is '\d+' in German|'(neunzehn|achtzig)'/, () => '11.1'],
  [/drei Viertel/, () => '11.3'],
];

/* ── One level ─────────────────────────────────────────────────────────── */
function buildLevel(level) {
  const plan = JSON.parse(readFileSync(path.join(ROOT, `scripts/path/${level.toLowerCase()}.json`), 'utf8'));
  const lv = level.toLowerCase();
  const rand = rng(`path-${level}`);
  const ofLevel = f => data(f).filter(x => x.level === level);

  const entries = ofLevel('vocab.json').flatMap(g => g.entries);
  // Words with the same meaning also count when a word has to be typed (die Wohnung, das Apartment)
  const meanings = t => t.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[,;/]/).map(x => x.replace(/[^\p{L}\d' ]/gu, ' ').trim().replace(/^(to|the|a|an) /, '').trim()).filter(Boolean);
  const isNoun = e => /^(der|die|das) /.test(e.w);
  const note = e => (e.t.match(/\([^)]*\)/g) ?? []).join(' ').toLowerCase();   // "(male)", "(of the alphabet)": then only words with the same note
  const twins = e => {
    const m = new Set(meanings(e.t));
    return entries.filter(x => x.w !== e.w && isNoun(x) === isNoun(e) && (!note(e) || note(x) === note(e)) && meanings(x.t).some(y => m.has(y))).map(x => x.w);
  };
  const word = new Map(entries.map(e => { const alt = twins(e); return [e.w, { w: e.w, t: e.t, de: e.de, en: e.en, ...(e.img ? { img: e.img } : {}), ...(alt.length ? { alt } : {}) }]; }));
  const byId = list => new Map(list.map(x => [x.id, x]));
  const dialogues = byId(ofLevel('convo.json')), stories = byId(ofLevel('stories.json')), texts = byId(ofLevel('read.json'));
  const allWriting = ofLevel('write.json');
  const writing = byId(allWriting.filter(w => !/ - Variante 2$/.test(w.title)));   // "Variante 2" repeats the same task
  const speaking = byId(ofLevel('speak.json')), basics = byId(ofLevel('listen.json')), exams = byId(ofLevel('listen_exams.json'));
  const phrases = new Map(ofLevel('redemittel.json').map(p => [p.cat, p]));
  const verbs = new Map(ofLevel('verbs.json').map(v => [v.verb, v]));
  const verbBank = data('verbquiz.json').filter(v => v.level === level && v.sentence);

  const ch = plan.chapters;
  mustCover('words', entries.map(e => e.w), ch.flatMap(c => c.words.flatMap(l => l.words)));
  mustCover('dialogues', [...dialogues.keys()], ch.flatMap(c => c.dialogues));
  mustCover('stories', [...stories.keys()], ch.flatMap(c => c.stories));
  mustCover('reading texts', [...texts.keys()], ch.flatMap(c => c.reading));
  mustCover('writing tasks', [...writing.keys()], ch.flatMap(c => c.writing));
  mustCover('speaking tasks', [...speaking.keys()], ch.map(c => c.speaking).filter(Boolean));
  mustCover('phrase sets', [...phrases.keys()], ch.map(c => c.phrases).filter(Boolean));
  mustCover('verbs', [...verbs.keys()], ch.flatMap(c => c.verbs));
  mustCover('listening parts',
    [...basics.keys(), ...[...exams.values()].flatMap(e => e.teile.map(t => `${e.id}:${t.num}`))],
    ch.flatMap(c => [...c.listening, ...c.exams.flatMap(id => exams.get(id).teile.map(t => `${id}:${t.num}`))]));

  /* Grammar sections: "7.3" is section 7.3 of chapter 7, "21.C" the part "C." of chapter 21 */
  const grammar = data('grammar.json');
  const section = ref => {
    const [c, s] = ref.split('.');
    const hit = grammar[Number(c)]?.sections.find(x => x.title.startsWith(/^\d/.test(s) ? `${ref} ` : `${s}. `));
    if (!hit) throw new Error(`Learning path: grammar section ${ref} not found`);
    return { ...hit, ref, chapter: grammar[Number(c)].ch };
  };

  const extra = JSON.parse(readFileSync(path.join(ROOT, `scripts/path/${lv}.extra.json`), 'utf8')).questions;

  /* Grammar questions: each question goes to the topic of the path it fits best */
  const topics = ch.flatMap((c, ci) => c.grammar.map((g, gi) => ({ key: `${ci}-${gi}`, sections: g.sections.map(section), qs: [] })));
  const tokens = s => (plain(s).toLowerCase().match(/[\p{L}0-9]+/gu) ?? []).filter(t => t.length > 1 && !STOP.has(t));
  for (const t of topics) {
    t.names = new Set(t.sections.map(s => s.chapter));
    t.bag = new Map();
    t.sections.forEach(s => {
      const add = (txt, w) => tokens(txt).forEach(k => t.bag.set(k, (t.bag.get(k) ?? 0) + w));
      add(s.title, 6); add(s.intro ?? '', 1);
      (s.tables ?? []).flat(2).forEach(x => add(x, 1));
      (s.examples ?? []).forEach(x => add(typeof x === 'string' ? x : `${x.de} ${x.en}`, .5));
      (s.notes ?? []).forEach(x => add(x, 1));
    });
  }
  const seenIn = new Map();
  topics.forEach(t => t.bag.forEach((_, k) => seenIn.set(k, (seenIn.get(k) ?? 0) + 1)));
  const left = [];
  /** Without doubles among the answers and without numbering in front */
  const tidy = q => {
    const opts = [...new Set(q.opts)];
    return { q: plain(q.q).replace(/^\(\d+\)\s*/, ''), o: opts, a: opts.indexOf(q.opts[q.ans]), ...(q.tip ? { e: plain(q.tip) } : {}), t: 'grammar' };
  };
  const asked = new Set();
  for (const q of ofLevel('gramquiz.json')) {
    const item = tidy(q);
    const same = `${item.q}|${item.o[item.a]}`;
    if (asked.has(same)) continue;
    asked.add(same);
    const pin = PINS.find(([re]) => re.test(item.q))?.[1](item.q);
    const home = pin && topics.find(t => t.sections.some(s => s.ref === pin));
    if (home) { home.qs.push({ ...item, score: 1 }); continue; }
    const possible = topics.filter(t => t.names.has(q.ch));
    const words = [...tokens(q.q), ...tokens(q.opts[q.ans]), ...tokens(q.opts[q.ans]), ...tokens(q.tip ?? '')];
    let best = null, top = 0;
    for (const t of possible) {
      const score = words.reduce((n, k) => n + (t.bag.has(k) ? Math.log(1 + t.bag.get(k)) * Math.log(1 + topics.length / seenIn.get(k)) : 0), 0) / Math.sqrt(1 + t.bag.size);
      if (score > top) { top = score; best = t; }
    }
    if (best) best.qs.push({ ...item, score: top }); else left.push(item);
  }
  // The hand-written questions come first
  for (const [ref, list] of Object.entries(extra)) {
    const t = topics.find(x => x.sections.some(s => s.ref === ref));
    if (!t) throw new Error(`Learning path: no grammar lesson for the extra questions of ${ref}`);
    for (const [q, o, e] of list) {
      if (new Set(o).size !== o.length) throw new Error(`Learning path: double answer in "${q}"`);
      const mixed = shuffle(o, rand);
      t.qs.push({ q, o: mixed, a: mixed.indexOf(o[0]), e, t: 'grammar', score: 100 });
    }
  }
  topics.forEach(t => t.qs.sort((a, b) => b.score - a.score));
  const clean = ({ score, ...q }) => q;   // eslint-disable-line @typescript-eslint/no-unused-vars
  const topicOf = (ci, gi) => topics.find(t => t.key === `${ci}-${gi}`);

  /* Word order: short sentences first, spread over the whole bank of each topic */
  const orderBank = new Map();
  for (const s of ofLevel('sentence_order.json')) {
    if (s.words.length > 9 || s.words.length < 3) continue;
    if (!orderBank.has(s.topic)) orderBank.set(s.topic, []);
    orderBank.get(s.topic).push(s);
  }
  const demand = new Map();
  ch.forEach(c => c.grammar.forEach(g => g.order.forEach(t => demand.set(t, (demand.get(t) ?? 0) + Math.ceil(12 / g.order.length)))));
  // The bank repeats one sentence for every person ("Ich habe…", "Du hast…"): take a different sentence each time
  for (const [t, list] of orderBank) {
    const families = new Map();
    for (const s of shuffle(list, rand)) {
      const key = s.answer.filter(w => /\p{L}/u.test(w)).at(-1);
      if (!families.has(key)) families.set(key, []);
      families.get(key).push(s);
    }
    const sorted = [...families.values()].map(f => f.sort((a, b) => a.words.length - b.words.length));
    sorted.sort((a, b) => a[0].words.length - b[0].words.length);
    const first = sorted.slice(0, Math.max(12, demand.get(t) ?? 0));
    const rest = sorted.slice(first.length);
    orderBank.set(t, [...first, ...rest].map(f => f.shift()).concat(sorted.flat()));
  }
  const orders = (wanted, n) => {
    const out = [];
    for (let i = 0; out.length < n && wanted.length && i < n * 4; i++) {
      const s = orderBank.get(wanted[i % wanted.length])?.shift();
      if (!s) continue;
      const end = /^[.?!]$/.test(s.answer.at(-1)) ? s.answer.at(-1) : '';
      const a = end ? s.answer.slice(0, -1) : s.answer;
      out.push({ a, ...(end ? { end } : {}), ...(s.tip ? { e: plain(s.tip) } : {}) });
    }
    return out;
  };

  /* Listening: answers without their "a) " prefix */
  const listenStep = (title, items, plays) => ({ k: 'listen', title, items, ...(plays ? { plays } : {}) });
  const teil = (ref, exam) => {
    if (basics.has(ref)) {
      const b = basics.get(ref);
      return listenStep(b.title, [{ turns: turns(b.audioScript), qs: b.questions.map(q => ({ q: q.q, o: q.opts, a: q.a, e: q.exp })) }]);
    }
    const [id, num] = ref.split(':');
    const t = exams.get(id).teile.find(x => x.num === Number(num));
    return listenStep(t.title, t.dialogs.map(d => ({
      turns: turns(d.script),
      qs: [t.type === 'tf'
        ? { q: d.statement, o: ['Richtig', 'Falsch'], a: d.correct ? 0 : 1 }
        : { q: d.q, o: d.opts.map(o => o.replace(/^[a-c]\)\s*/, '')), a: d.a }],
    })), exam ? t.maxPlays : 0);
  };

  /* Revision: words of earlier chapters come back after 1, 2, 4 and 7 chapters */
  const pools = ch.map(c => shuffle(c.words.flatMap(l => l.words), rand));
  const older = (ci, quota) => {
    const out = [];
    for (const [lag, n] of quota) for (let i = 0; i < n; i++) {
      let from = ci - lag;
      if (from < 0) from = ci - 1 - (i % Math.max(1, ci));
      if (from >= 0 && pools[from]?.length) out.push(pools[from].shift());
    }
    return out;
  };

  const MIN = { words: .3, wquiz: .15, dialog: 1.5, story: 2.5, grammar: 3, quiz: .3, phrases: .2, pquiz: .15, verbs: .3, read: 2.5, listen: .6, write: 3, role: 2, speak: 2, review: .25 };
  const minutes = steps => Math.max(3, Math.round(steps.reduce((m, s) => m + (MIN[s.k] ?? 1) * (
    s.k === 'words' || s.k === 'wquiz' ? s.w.length : s.k === 'quiz' ? s.qs.length + s.ord.length : s.k === 'phrases' || s.k === 'pquiz' ? s.set.phrases.length
      : s.k === 'verbs' ? s.verbs.length : s.k === 'grammar' ? s.sections.length : s.k === 'listen' ? s.items.length
        : s.k === 'review' ? s.n + s.old.length + s.nq + s.no : 1), 0)));

  const roadmap = [];
  const files = [];
  ch.forEach((c, ci) => {
    const cid = `${lv}-${String(ci + 1).padStart(2, '0')}`;
    const own = c.words.flatMap(l => l.words);
    const used = new Set(own);
    const lessons = [];
    const add = (id, type, title, steps, extra = {}) =>
      lessons.push({ id: `${cid}-${id}`, type, title, min: minutes(steps), ...extra, steps });
    const story = id => { const s = stories.get(id); return { title: s.title, titleEn: s.titleEn, de: sentences(s.de), en: s.en.split(/\n\n+/), vocab: s.vocab }; };
    const dialogue = id => { const d = dialogues.get(id); const voice = voices(d.lines.map(l => l.speaker)); return { title: d.title, about: d.description, lines: d.lines.map(l => ({ who: l.speaker, side: l.side, v: voice(l.speaker), de: l.de, en: l.en })) }; };
    const talk = [...c.dialogues], tales = [...c.stories];

    const wordLesson = i => {
      const l = c.words[i];
      if (!l) return;
      const img = l.words.map(w => word.get(w).img).find(Boolean);
      const steps = [{ k: 'words', w: l.words }, { k: 'wquiz', w: l.words }];
      if (talk.length) steps.push({ k: 'dialog', d: dialogue(talk.shift()) });
      add(`w${i + 1}`, 'words', l.title, steps, img ? { img } : {});
    };
    const grammarLesson = i => {
      const g = c.grammar[i];
      if (!g) return;
      const t = topicOf(ci, i);
      const met = [...ch.slice(0, ci).flatMap(x => x.words.flatMap(l => l.words)), ...c.words.slice(0, i + 1).flatMap(l => l.words)].map(w => word.get(w));
      const drill = { '1.1': [4, 'der'], '2.1': [6, 'der'], '2.2': [4, 'ein'] }[g.sections[0]];
      const qs = t.qs.splice(0, 10 - (drill?.[0] ?? 0)).map(clean);
      if (drill) qs.push(...articleQuestions(met, ...drill, rand));
      for (const ref of g.sections) if (DRILLS[ref]) {
        const [tense, list, n] = DRILLS[ref];
        qs.push(...verbQuestions(list.map(v => verbs.get(v)).filter(Boolean), n, tense, verbBank, rand));
      }
      const steps = [
        { k: 'grammar', sections: t.sections.map(({ title, intro, tables, examples, notes }) => ({ title, intro, tables, examples, notes })) },
        { k: 'quiz', qs, ord: orders(g.order, 5) },
      ];
      if (tales.length) steps.push({ k: 'story', s: story(tales.shift()) });
      add(`g${i + 1}`, 'grammar', g.title, steps);
    };
    const reviewStep = (test) => {
      const mine = test ? own : [...(c.words[0]?.words ?? []), ...(c.words[1]?.words ?? [])];
      const old = older(ci, test ? [[1, 1], [2, 1], [3, 1], [5, 1]] : [[1, 3], [2, 2], [4, 2], [7, 1]]);
      old.forEach(w => used.add(w));
      const back = test ? [] : [ci - 1, ci - 2].filter(x => x >= 0);
      // Own topics first; what is left over comes back later: 1 and 2 chapters on in the
      // revision, 3 chapters on (and in the very last test) in the chapter test
      const sweep = !test ? [] : ci === ch.length - 1 ? ch.map((_, x) => x) : [ci - 3].filter(x => x >= 0);
      const pool = [
        ...c.grammar.flatMap((_, gi) => (test || gi === 0) ? topicOf(ci, gi).qs.splice(0, 4) : []),
        ...back.flatMap(b => ch[b].grammar.flatMap((_, gi) => topicOf(b, gi).qs.splice(0, 2))),
        ...sweep.flatMap(b => ch[b].grammar.flatMap((_, gi) => topicOf(b, gi).qs.splice(0))),
      ].map(clean);
      const vs = c.verbs.length ? verbQuestions(shuffle(c.verbs, rand).slice(0, 4).map(v => verbs.get(v)), 1, 'present', verbBank, rand) : [];
      const qs = [...pool, ...(test || pool.length < 4 ? vs : [])];
      const ord = orders([...new Set([c, ...back.map(b => ch[b])].flatMap(x => x.grammar.flatMap(g => g.order)))], test ? 8 : 5);
      return { k: 'review', w: mine, n: Math.min(mine.length, test ? 10 : 8), old, qs, nq: Math.min(qs.length, test ? 6 : 5), ord, no: Math.min(ord.length, 3), ...(test ? { test: true } : {}) };
    };

    wordLesson(0);
    grammarLesson(0);
    wordLesson(1);
    if (c.verbs.length) {
      const list = c.verbs.map(v => verbs.get(v));
      const half = Math.ceil(list.length / 2);
      const card = v => ({ verb: v.verb, meaning: v.meaning, irregular: !!v.irregular, present: v.present, perfekt: v.perfekt['er/sie/es'] });
      add('v', 'verbs', { en: `Verbs: ${c.verbs.slice(0, 3).join(', ')} …`, de: `Verben: ${c.verbs.slice(0, 3).join(', ')} …` }, [list.slice(0, half), list.slice(half)].flatMap(part => [
        { k: 'verbs', verbs: part.map(card) },
        { k: 'quiz', qs: verbQuestions(part, 2, 'present', verbBank, rand), ord: [] },
      ]));
    }
    const revisionAt = lessons.length;
    wordLesson(2);
    grammarLesson(1);
    if (c.phrases) {
      const p = phrases.get(c.phrases);
      const set = { en: p.en, de: p.cat, phrases: p.phrases };
      const steps = [{ k: 'phrases', set }, { k: 'pquiz', set }];
      const last = talk.splice(c.words.length - 3, 1)[0];
      if (last) steps.push({ k: 'dialog', d: dialogue(last) });
      add('p', 'phrases', { en: `Useful phrases: ${p.en}`, de: 'Redemittel' }, steps);
    }
    wordLesson(3);
    grammarLesson(2);
    wordLesson(4);

    const readSteps = c.reading.map(id => { const t = texts.get(id); return { k: 'read', title: t.title, text: t.text, qs: t.questions.map(q => (q.type === 'TF' ? { q: q.q, o: ['Richtig', 'Falsch'], a: q.a ? 0 : 1, e: q.exp } : { q: q.q, o: q.opts, a: q.a, e: q.exp })) }; });
    const readStory = tales.shift();
    if (readStory) readSteps.push({ k: 'story', s: story(readStory) });
    add('rd', 'reading', { en: 'Reading practice', de: 'Lesen' }, readSteps, { sub: c.reading.map(id => texts.get(id).title).join(' · ') });

    if (c.listening.length) {
      const steps = c.listening.map(ref => teil(ref, false));
      const tale = tales.shift();
      if (tale) steps.push({ k: 'story', s: story(tale), listen: true });
      add('l', 'listening', { en: 'Listening practice', de: 'Hören' }, steps);
    }

    const write = [...c.writing.map(id => ({ k: 'write', x: writing.get(id) }))];
    const again = ch[ci - 3]?.writing[0];   // the first task of three chapters ago comes back
    if (again) write.push({ k: 'write', x: writing.get(again), again: true });
    const say = c.speaking ? [{ k: 'speak', x: speaking.get(c.speaking) }] : [];
    add('ws', 'speaking', { en: 'Speak and write', de: 'Sprechen und schreiben' }, [{ k: 'role', d: dialogue(c.dialogues[0]) }, ...say, ...write]
      .map(s => (s.k === 'write' ? { ...s, x: { title: s.x.title, type: s.x.type, scenario: s.x.scenario, template: s.x.template, answers: s.x.answers, bank: s.x.bank ?? [], tip: s.x.tip } } : s)));

    c.exams.forEach((id, i) => add(`x${i + 1}`, 'exam', { en: `Listening exam: ${exams.get(id).title.replace('Prüfungssatz', 'set')}`, de: `Hörprüfung: ${exams.get(id).title}` },
      exams.get(id).teile.map(t => teil(`${id}:${t.num}`, true))));

    // The revision stop sits in the middle; stories that found no place go there
    const at = lessons.length;
    add('r', 'review', { en: 'Look back and practise', de: 'Zurückblicken und üben' }, [reviewStep(false), ...tales.map(id => ({ k: 'story', s: story(id) }))]);
    lessons.splice(revisionAt, 0, lessons.splice(at, 1)[0]);
    add('t', 'test', { en: `Chapter ${ci + 1} test`, de: `Test Kapitel ${ci + 1}` }, [reviewStep(true)]);
    if (talk.length) throw new Error(`Learning path: chapter ${ci + 1} has ${talk.length} dialogue(s) without a lesson`);

    files.push([`${cid}.json`, { id: cid, words: Object.fromEntries([...used].map(w => [w, word.get(w)])), lessons: Object.fromEntries(lessons.map(l => [l.id, l.steps])) }]);
    roadmap.push({ id: cid, icon: c.icon, title: c.title, lessons: lessons.map(({ steps, ...l }) => ({ ...l, steps: steps.length })) });
  });

  const outDir = path.join(ROOT, 'public/data/path');
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(outDir)) if (f.startsWith(`${lv}-`)) rmSync(path.join(outDir, f));
  const hash = createHash('sha1');
  for (const [name, content] of files) {
    const text = JSON.stringify(content);
    hash.update(text);
    writeFileSync(path.join(outDir, name), text + '\n');
  }
  const all = roadmap.flatMap(c => c.lessons);
  const roadmapFile = {
    level, title: plan.title, v: hash.digest('hex').slice(0, 10),   // cache key of the chapter files
    counts: { words: entries.length, grammar: topics.length, dialogues: dialogues.size, stories: stories.size, lessons: all.length },
    chapters: roadmap,
  };
  mkdirSync(path.join(ROOT, 'lib/path'), { recursive: true });
  writeFileSync(path.join(ROOT, `lib/path/${lv}.json`), JSON.stringify(roadmapFile, null, 1) + '\n');
  console.log(`learning path ${level}: ${roadmap.length} chapters, ${all.length} lessons, about ${Math.round(all.reduce((m, l) => m + l.min, 0) / 60)} hours; grammar questions not placed: ${left.length + topics.reduce((n, t) => n + t.qs.length, 0)}`);
  return { topics, files, roadmap: roadmapFile };
}

/** Words that say nothing about a question's topic */
const STOP = new Set('the a an is are was of in on to and or for with which what how does do you it this that word words sentence correct german english mean means form use used der die das ein eine ist sind und oder nicht was wie wo welche welcher welches'.split(' '));

export function build() { return ['A1'].map(buildLevel); }
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build();
