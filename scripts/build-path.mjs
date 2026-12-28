/* Builds the learning path ("Lernpfad") of a level from its curriculum and the
   site's data files. Runs before `npm run dev` and `npm run build`; by hand:
     node scripts/build-path.mjs

   In:   scripts/path/<level>.json   the hand-made plan: chapters, themed word
                                     lessons, grammar topics, dialogues, stories…
         public/data/*.json          the material itself
         lib/lessonVideos.json       the lesson videos: marks grammar lessons and counts their minutes
   Out:  lib/path/<level>.json             the roadmap (chapters, lessons, titles)
         public/data/path/<level>-NN.json  everything the lessons of chapter NN need

   The build stops when a word, phrase set, dialogue, story, reading text, writing
   task, speaking task, listening exam or verb of the level is missing from the
   plan or used twice, so the path always covers the whole level.

   A grammar lesson with "later": true came to the plan when the path was already live.
   It gets its own random numbers, and only the questions that "pick" or "questions" give
   it, so the other lessons keep theirs.

   Besides the plan each level has scripts/path/<level>.extra.json:
     questions  hand-written grammar questions: section → [question, [right, wrong…], why, what to do?];
                "16:1#2" means the second lesson about that section
     skip       parts of "question > right answer" in gramquiz.json: questions that are wrong
                or have two right answers
     pick       [pattern, lesson(s)]: which grammar lesson ("3.2" = chapter 3, second topic)
                a question belongs to; the first pattern that fits decides
     strict     questions without a pattern stay out (no guessing by text match)
     orders     hand-written word order: section → [parts of the sentence, why]; such a lesson
                takes nothing from the bank of its "order" topics
     voices     listening texts without names: one f or m per sentence */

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
/** Length in seconds of the video about a grammar section, 0 without one (same match as lib/lessonVideos.ts) */
const VIDEOS = JSON.parse(readFileSync(path.join(ROOT, 'lib/lessonVideos.json'), 'utf8'));
const videoSec = section => VIDEOS[/^\d+\.\d+/.exec(section.title)?.[0]]?.sec ?? 0;
const LEVELS = ['A1', 'A2', 'B1', 'B2'];
const upTo = level => LEVELS.slice(0, LEVELS.indexOf(level) + 1);
/** What the levels before have used already (B2 also revises with questions and sentences of B1) */
const used = { questions: new Set(), sentences: new Set() };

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
const WOMEN = new Set(`Frau Mutter Mama Oma Kind Mädchen Servicekraft Marktfrau Sprechstundenhilfe Reisebüroangestellte Aiko Alina Amara Amira Amy Anja Anna
  Bettina Camille Carla Celine Clara Cora Elena Elisa Emma Eva Fatima Gabi Giulia Greta Gudrun Hana Hanna Hannah Hildegard Inge Ingrid Jana Janine Julia Karin
  Katja Katrin Kim Klara Lara Laura Lea Leila Lena Leonie Liesel Lisa Luisa Maria Marie Marta Mei Mia Mira Miriam Monika Nadia Nele Nina Nora Paula Petra Pia
  Priya Rania Renate Ruth Sabine Sandra Sara Sarah Sofie Sophia Sophie Tanja Valentina Vera Yuki`.split(/\s+/));
const MEN = new Set(['Martin', 'Konstantin']);   // end like Lehrerin, but are men
const isWoman = name => /\bFrau\b/.test(name) || (!/\bHerr\b/.test(name) && !MEN.has(name) && (WOMEN.has(name.split(' ')[0]) || /in$/.test(name.split(' ')[0])));
/** Two different voices for the first two speakers, by gender where possible */
function voices(names) {
  const [a, b] = [...new Set(names)];
  const va = isWoman(a) ? 'f' : 'm';
  const vb = b === undefined ? va : isWoman(b) === isWoman(a) ? (va === 'f' ? 'm' : 'f') : isWoman(b) ? 'f' : 'm';
  return name => (name === b ? vb : name === a ? va : isWoman(name) ? 'f' : 'm');
}
const LABEL = /(^|[.!?…]\s+)((?:Mann|Frau|Kind|Mutter|Vater|Anna|Tom|Kunde|Kundin|Kellner|Gast|Arzt|Patient|Student|Lehrer|Schüler|Bäcker|Tourist|Polizist|Verkäufer|Sekretärin|Rezeptionist|Bibliothekarin)(?:in)?(?: am Schalter| an der Kasse| [AB])?):\s/gu;
const ANY_LABEL = /(^|[.!?…]\s+)(\p{Lu}\p{L}{2,}):\s/gu;   // from A2 on every "Name:" in a short dialogue is a speaker
/** "Mann: … Frau: …" → one line per speaker, so each is read by their own voice */
function turns(script, label = LABEL) {
  const marks = [...script.matchAll(label)];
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
/** A story as paragraphs of sentences ("Dr. Klein" and "am 3. Mai" stay together) */
const sentences = text => text.split(/\n\n+/).map(p => p.replace(/\n/g, ' ').split(/(?<=[.!?…][“”"']?)(?<!\b(?:Dr|Prof|Nr|St|ca|bzw|usw|z\. ?B|\d{1,2})\.)\s+(?=[„"“'\p{Lu}\d])/u));
/** A text without names of speakers, read sentence by sentence: `plan` has one f or m per sentence */
function readAloud(text, plan) {
  const all = sentences(text).flat();
  if (plan && plan.length !== all.length) throw new Error(`Learning path: ${plan.length} voices for ${all.length} sentences: ${text.slice(0, 60)}…`);
  const voice = plan ? i => plan[i] : () => (text.length % 2 ? 'f' : 'm');
  return all.map((de, i) => ({ v: voice(i), de }));
}

/* ── Verb questions, made from the conjugation tables ──────────────────── */
const PRONOUN = { ich: 'ich', du: 'du', 'er/sie/es': 'er', wir: 'wir', ihr: 'ihr', 'sie/Sie': 'sie' };
const TENSE = { present: 'Präsens', praeteritum: 'Präteritum', perfekt: 'Perfekt' };
/** Verbs that are only used with "es" or a thing, never "ich regne" */
const ONLY_IT = new Set(['regnen', 'dauern', 'passieren', 'kosten', 'fließen', 'schmelzen', 'schmecken', 'schmerzen', 'scheinen', 'reichen', 'erscheinen',
  'klappen', 'stattfinden', 'wehtun', 'leidtun', 'schneien', 'erfolgen', 'ertönen', 'vergehen', 'zerfallen', 'reifen', 'funktionieren', 'basieren', 'schrumpfen', 'aussterben', 'aufgehen', 'aufkommen',
  'gelingen', 'misslingen', 'betragen', 'betreffen', 'geschehen', 'blitzen', 'donnern', 'hageln', 'sich ereignen', 'sich lohnen', 'ausfallen', 'ausreichen', 'genügen', 'gelten', 'klingen', 'krachen',
  'blühen', 'brennen', 'feststehen', 'vorkommen', 'entstehen', 'ablaufen', 'zusammenhängen', 'bedeuten', 'enthalten', 'einfallen', 'nützen', 'kaputtgehen', 'erfordern']);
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
const DRILLS_A2 = {
  '5.6': ['perfekt', ['verstehen', 'vergessen', 'bringen', 'denken', 'treffen', 'erzählen', 'umziehen', 'laufen', 'bestellen', 'aufräumen'], 1],
  '3.3': ['present', ['sich beeilen', 'sich bedanken', 'sich ärgern', 'sich unterhalten', 'sich fühlen', 'sich verspäten', 'sich verlieben'], 1],
  '5.5': ['present', ['abholen', 'aufräumen', 'vorbereiten', 'aussehen', 'einschlafen', 'zuhören', 'vorstellen', 'mitbringen'], 1],
  '5.7': ['praeteritum', ['sein', 'haben', 'können', 'müssen', 'wollen', 'dürfen', 'sollen'], 1],
  '5.4': ['present', ['dürfen', 'sollen', 'müssen', 'können', 'wollen', 'mögen'], 1],
};
const drillsOf = level => (level === 'A1' ? DRILLS : level === 'A2' ? DRILLS_A2 : {});
/** The tenses the verb lessons practise: one question per verb and tense */
const VERB_TENSES = { A1: ['present', 'present'], A2: ['present', 'perfekt'], B1: ['praeteritum', 'perfekt'], B2: ['praeteritum', 'perfekt'] };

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
      out.push({ q: `___ ${noun}`, k: 'ein or eine?', o: ['ein', 'eine'], a: art === 'die' ? 1 : 0, e: `${e.w} → ${art === 'die' ? 'eine' : 'ein'} ${noun} (${e.en})`, t: 'grammar' });
    } else out.push({ q: `___ ${noun}`, k: 'der, die or das?', o: ['der', 'die', 'das'], a: ['der', 'die', 'das'].indexOf(art), e: `${e.w} = ${e.en}`, t: 'grammar' });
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

/* ── The road: in which order the lessons of a chapter come ───────────────
   n says how many lessons of each kind the chapter has: w words, g grammar, v verbs,
   p phrases, rd reading, h texts to listen to, l listening practice, ws speaking and
   writing, r revision. A stop is written "w0", "g1"…; the exams and the chapter test
   always come last. */
const PHASES = { A1: ['w0', 'g0', 'w1', 'v0', 'r0', 'w2', 'g1', 'p0', 'w3', 'g2', 'w4', 'rd0', 'l0', 'ws0'] };
function road(level, n) {
  if (PHASES[level]) return PHASES[level].filter(s => Number(s.match(/\d+/)[0]) < n[s.match(/\D+/)[0]]);
  const between = ['g0', 'v0', 'rd0', 'p0', 'h0', 'l0', 'g1', 'v1', 'ws0', 'rd1', 'p1', 'g2', 'ws1', 'rd2'].filter(s => Number(s.at(-1)) < n[s.slice(0, -1)]);
  const reviewAfter = n.r > 1 ? [Math.round(n.w / 3), Math.round((2 * n.w) / 3)] : [Math.max(2, Math.floor(n.w / 2))];
  const out = [];
  for (let i = 0; i < n.w; i++) {
    out.push(`w${i}`, ...between.slice(Math.ceil((i * between.length) / n.w), Math.ceil(((i + 1) * between.length) / n.w)));
    const r = reviewAfter.indexOf(i + 1);
    if (r >= 0) out.push(`r${r}`);
  }
  return out;
}
const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/* ── One level ─────────────────────────────────────────────────────────── */
function buildLevel(level) {
  const plan = JSON.parse(readFileSync(path.join(ROOT, `scripts/path/${level.toLowerCase()}.json`), 'utf8'));
  const lv = level.toLowerCase();
  const rand = rng(`path-${level}`);
  const ofLevel = f => data(f).filter(x => x.level === level);

  const entries = ofLevel('vocab.json').flatMap(g => g.entries);
  // Words with the same meaning also count when a word has to be typed (die Wohnung, das Apartment)
  const cut = t => t.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[,;/]/).map(x => x.replace(/[^\p{L}\d' ]/gu, ' ').trim().replace(/^(to|the|a|an) /, '').trim()).filter(Boolean);
  const known = new Map(entries.map(e => [e.t, cut(e.t)]));
  const meanings = t => known.get(t);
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
  const metVerbs = new Map(data('verbs.json').filter(v => upTo(level).includes(v.level)).map(v => [v.verb, v]));
  // B2 has no verbs of its own: its lessons take up demanding verbs of the levels before, now also in the Präteritum
  const ownVerbs = ofLevel('verbs.json');
  const verbs = ownVerbs.length ? new Map(ownVerbs.map(v => [v.verb, v])) : metVerbs;
  const verbBank = data('verbquiz.json').filter(v => upTo(level).includes(v.level) && v.sentence);
  const drills = drillsOf(level);
  const sets = c => [c.phrases ?? []].flat();   // one phrase set, several or none

  const ch = plan.chapters;
  mustCover('words', entries.map(e => e.w), ch.flatMap(c => c.words.flatMap(l => l.words)));
  mustCover('dialogues', [...dialogues.keys()], ch.flatMap(c => c.dialogues));
  mustCover('stories', [...stories.keys()], ch.flatMap(c => c.stories));
  mustCover('reading texts', [...texts.keys()], ch.flatMap(c => [...c.reading, ...(c.heard ?? [])]));
  mustCover('writing tasks', [...writing.keys()], ch.flatMap(c => c.writing));
  mustCover('speaking tasks', [...speaking.keys()], ch.map(c => c.speaking).filter(Boolean));
  mustCover('phrase sets', [...phrases.keys()], ch.flatMap(sets));
  const planned = ch.flatMap(c => c.verbs);
  mustCover('verbs', ownVerbs.length ? [...verbs.keys()] : [...new Set(planned)].filter(v => verbs.has(v)), planned);
  mustCover('listening parts',
    [...basics.keys(), ...[...exams.values()].flatMap(e => e.teile.map(t => `${e.id}:${t.num}`))],
    ch.flatMap(c => [...c.listening, ...c.exams.flatMap(id => exams.get(id).teile.map(t => `${id}:${t.num}`))]));

  /* Grammar sections: "7.3" is section 7.3 of chapter 7, "21.C" the part "C." of chapter 21,
     "17:2" the third section of chapter 17 (chapters 14 to 20 have no numbers) */
  const grammar = data('grammar.json');
  const section = ref => {
    const [c, s] = ref.split(/[.:]/);
    const hit = ref.includes(':') ? grammar[Number(c)]?.sections[Number(s)] : grammar[Number(c)]?.sections.find(x => x.title.startsWith(/^\d/.test(s) ? `${ref} ` : `${s}. `));
    if (!hit) throw new Error(`Learning path: grammar section ${ref} not found`);
    return { ...hit, ref, chapter: grammar[Number(c)].ch };
  };

  const extraOf = l => JSON.parse(readFileSync(path.join(ROOT, `scripts/path/${l.toLowerCase()}.extra.json`), 'utf8'));
  const { questions: extra, orders: ownOrders = {}, skip = [], pick = [], strict = false, voices: voicePlan = {} } = extraOf(level);

  /* Grammar questions: each question goes to the topic of the path it fits best */
  const topics = ch.flatMap((c, ci) => c.grammar.map((g, gi) => ({ key: `${ci}-${gi}`, pos: `${ci + 1}.${gi + 1}`, sections: g.sections.map(section), later: !!g.later, qs: [], rand: g.later ? rng(`path-${level}-${g.sections[0]}`) : rand })));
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
  const first = topics.filter(t => !t.later);
  first.forEach(t => t.bag.forEach((_, k) => seenIn.set(k, (seenIn.get(k) ?? 0) + 1)));
  const left = [];
  /** Without doubles among the answers and without numbering in front */
  const tidy = q => {
    const opts = [...new Set(q.opts)];
    return { q: plain(q.q).replace(/^\(\d+\)\s*/, ''), o: opts, a: opts.indexOf(q.opts[q.ans]), ...(q.task ? { k: q.task } : {}), ...(q.tip ? { e: plain(q.tip) } : {}), t: 'grammar' };
  };
  const asked = new Set();
  const at = pos => { const t = topics.find(x => x.pos === pos); if (!t) throw new Error(`Learning path: there is no grammar lesson ${pos}`); return t; };
  const rules = pick.map(([re, to]) => ({ re: new RegExp(re, 'iu'), to: [to].flat().filter(Boolean).map(at) }));
  const wrong = new Set(skip);
  const withKey = q => `${q.q} > ${q.opts[q.ans]}`;
  const allowed = (list, wrongOnes) => list.filter(q => ![...wrongOnes].some(w => withKey(q).includes(w)));
  skip.forEach(w => { if (!ofLevel('gramquiz.json').some(q => withKey(q).includes(w))) throw new Error(`Learning path: nothing to skip for "${w}"`); });
  const bank = allowed(ofLevel('gramquiz.json'), wrong);
  // B2 has few questions of its own; it revises with those of B1, new ones first
  if (level === 'B2') bank.push(...allowed(data('gramquiz.json').filter(q => q.level === 'B1'), extraOf('B1').skip));
  for (const q of bank) {
    const item = tidy(q);
    if (item.o.length < 2) continue;
    const same = `${item.q}|${item.o[item.a]}`;
    if (asked.has(same)) continue;
    asked.add(same);
    const rule = rules.find(x => x.re.test(`${item.q} | ${item.o[item.a]} | ${q.ch}`));
    if (rule) {   // several lessons about the same thing share the questions
      const t = [...rule.to].sort((a, b) => a.qs.length - b.qs.length)[0];
      t?.qs.push({ ...item, score: used.questions.has(item.q) ? .1 : q.level === level ? 2 : 1 });
      continue;
    }
    if (strict) { left.push(item); continue; }
    const pin = PINS.find(([re]) => re.test(item.q))?.[1](item.q);
    const home = pin && first.find(t => t.sections.some(s => s.ref === pin));
    if (home) { home.qs.push({ ...item, score: 1 }); continue; }
    const possible = first.filter(t => t.names.has(q.ch));
    const words = [...tokens(q.q), ...tokens(q.opts[q.ans]), ...tokens(q.opts[q.ans]), ...tokens(q.tip ?? '')];
    let best = null, top = 0;
    for (const t of possible) {
      const score = words.reduce((n, k) => n + (t.bag.has(k) ? Math.log(1 + t.bag.get(k)) * Math.log(1 + first.length / seenIn.get(k)) : 0), 0) / Math.sqrt(1 + t.bag.size);
      if (score > top || (best && score === top && t.qs.length < best.qs.length)) { top = score; best = t; }
    }
    if (best) best.qs.push({ ...item, score: top }); else left.push(item);
  }
  // The hand-written questions come first
  for (const [name, list] of Object.entries(extra)) {
    const [ref, no = '1'] = name.split('#');
    const t = topics.filter(x => x.sections.some(s => s.ref === ref))[Number(no) - 1];
    if (!t) throw new Error(`Learning path: no grammar lesson for the extra questions of ${name}`);
    for (const [q, o, e, k] of list) {
      if (new Set(o).size !== o.length) throw new Error(`Learning path: double answer in "${q}"`);
      const mixed = shuffle(o, t.rand);
      t.qs.push({ q, o: mixed, a: mixed.indexOf(o[0]), ...(k ? { k } : {}), e, t: 'grammar', score: 100 });
    }
  }
  if (strict) topics.forEach(t => { t.qs = shuffle(t.qs, t.rand); });
  topics.forEach(t => t.qs.sort((a, b) => b.score - a.score));
  const clean = ({ score, ...q }) => q;   // eslint-disable-line @typescript-eslint/no-unused-vars
  const topicOf = (ci, gi) => topics.find(t => t.key === `${ci}-${gi}`);

  /* Word order: short sentences first, spread over the whole bank of each topic */
  const orderBank = new Map();
  const [shortest, longest] = { A1: [3, 9], A2: [4, 10], B1: [5, 13], B2: [8, 15] }[level];
  // From A2 on a comma stays with the word before it. B2 has no sentences of its own: it goes on with those of B1
  const glue = a => (level === 'A1' ? a : a.reduce((out, w) => (w === ',' && out.length ? [...out.slice(0, -1), `${out.at(-1)},`] : [...out, w]), []));
  const bySize = level === 'B2' ? (a, b) => b.words.length - a.words.length : (a, b) => a.words.length - b.words.length;
  for (const s of level === 'B2' ? data('sentence_order.json').filter(x => x.level === 'B1' && !used.sentences.has(x.correct)) : ofLevel('sentence_order.json')) {
    if (s.words.length > longest || s.words.length < shortest) continue;
    if (!orderBank.has(s.topic)) orderBank.set(s.topic, []);
    orderBank.get(s.topic).push({ ...s, answer: glue(s.answer) });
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
    const sorted = [...families.values()].map(f => f.sort(bySize));
    sorted.sort((a, b) => bySize(a[0], b[0]));
    const first = sorted.slice(0, Math.max(12, demand.get(t) ?? 0));
    const rest = sorted.slice(first.length);
    orderBank.set(t, [...first, ...rest].map(f => f.shift()).concat(sorted.flat()));
  }
  const orders = (wanted, n, later) => {
    const out = [];
    for (let i = 0; out.length < n && wanted.length && i < n * 4; i++) {
      const s = orderBank.get(wanted[i % wanted.length])?.shift();
      if (!s) continue;
      if (!later) used.sentences.add(s.correct);
      const end = /^[.?!]$/.test(s.answer.at(-1)) ? s.answer.at(-1) : '';
      const a = end ? s.answer.slice(0, -1) : s.answer;
      out.push({ a, ...(end ? { end } : {}), ...(s.tip ? { e: plain(s.tip) } : {}) });
    }
    return out;
  };

  /* Word order of a lesson: its own sentences, or some from the bank */
  Object.keys(ownOrders).forEach(ref => { if (!topics.some(t => t.sections.some(s => s.ref === ref))) throw new Error(`Learning path: no grammar lesson for the word order of ${ref}`); });
  const ordersOf = g => {
    const own = g.sections.flatMap(ref => ownOrders[ref] ?? []);
    if (!own.length) return orders(g.order, 5, g.later);
    return own.map(([parts, e]) => {
      const end = /[.?!]$/.test(parts.at(-1)) ? parts.at(-1).at(-1) : '';
      return { a: end ? [...parts.slice(0, -1), parts.at(-1).slice(0, -1)] : parts, ...(end ? { end } : {}), ...(e ? { e } : {}) };
    });
  };

  /* Listening: answers without their "a) " prefix */
  const listenStep = (title, items, plays) => ({ k: 'listen', title, items, ...(plays ? { plays } : {}) });
  const rightWrong = (q, ok, e) => ({ q, o: ['Richtig', 'Falsch'], a: ok ? 0 : 1, ...(e ? { e } : {}) });
  const oneOf = x => ({ q: x.q, o: x.opts.map(o => o.replace(/^[a-c]\)\s*/, '')), a: x.a });
  const teil = (ref, exam) => {
    if (basics.has(ref)) {
      const b = basics.get(ref);
      return listenStep(b.title, [{ turns: level === 'A1' ? turns(b.audioScript) : readAloud(b.audioScript, voicePlan[ref]), qs: b.questions.map(q => ({ q: q.q, o: q.opts, a: q.a, e: q.exp })) }]);
    }
    const [id, num] = ref.split(':');
    const t = exams.get(id).teile.find(x => x.num === Number(num));
    const plays = exam ? t.maxPlays ?? 2 : 0;
    // One recording with several questions
    if (t.audioScript) return listenStep(t.title, [{ turns: readAloud(t.audioScript, voicePlan[ref]), qs: t.dialogs ? t.dialogs.map(d => rightWrong(d.statement, d.correct)) : t.questions.map(oneOf) }], plays);
    return listenStep(t.title, t.dialogs.map(d => ({
      turns: turns(d.script, level === 'A1' ? LABEL : ANY_LABEL),
      qs: [t.type === 'tf' ? rightWrong(d.statement, d.correct) : oneOf(d)],
    })), plays);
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
  const long = s => (s.k === 'read' ? s.text.length / 700 + .3 * s.qs.length : s.items.reduce((m, x) => m + x.turns.reduce((n, t) => n + t.de.length, 0) / 800 + .25 * x.qs.length, 0));
  const minutes = steps => Math.max(3, Math.round(steps.reduce((m, s) => m + (level === 'B2' && s.k === 'speak' ? s.x.duration / 60 : level !== 'A1' && (s.k === 'read' || s.k === 'listen') ? long(s) : (MIN[s.k] ?? 1) * (
    s.k === 'words' || s.k === 'wquiz' ? s.w.length : s.k === 'quiz' ? s.qs.length + s.ord.length : s.k === 'phrases' || s.k === 'pquiz' ? s.set.phrases.length
      : s.k === 'verbs' ? s.verbs.length : s.k === 'grammar' ? s.sections.reduce((n, x) => n + Math.max(1, videoSec(x) / 60 / MIN.grammar), 0) : s.k === 'listen' ? s.items.length
        : s.k === 'review' ? s.n + s.old.length + s.nq + s.no : 1)), 0)));

  const roadmap = [];
  const files = [];
  ch.forEach((c, ci) => {
    const cid = `${lv}-${String(ci + 1).padStart(2, '0')}`;
    const own = c.words.flatMap(l => l.words);
    const inFile = new Set(own);
    const lessons = new Map();   // stop on the road → lesson
    const a1 = level === 'A1';
    const add = (stop, id, type, title, steps, extra = {}) => {
      if (steps.length) lessons.set(stop, { id: `${cid}-${id}`, type, title, min: minutes(steps), ...extra, steps });
    };
    const nth = (name, i) => (i ? `${name}${i + 1}` : name);   // v, v2, v3…
    const story = id => { const s = stories.get(id); return { key: s.id, title: s.title, titleEn: s.titleEn, de: sentences(s.de), en: s.en.split(/\n\n+/), vocab: s.vocab }; };
    const dialogue = id => {
      const d = dialogues.get(id);
      const lines = d.lines.map(l => ({ ...l, speaker: l.speaker ?? d.lines.find(x => x.side === l.side && x.speaker).speaker }));
      const voice = voices(lines.map(l => l.speaker));
      return { key: `${d.level}-${d.id}`, title: d.title, about: d.description, lines: lines.map(l => ({ who: l.speaker, side: l.side, v: voice(l.speaker), de: l.de, en: l.en })) };
    };

    /* How the material is cut into lessons */
    const phraseSets = [];   // small sets together, up to about 16 phrases
    for (const p of sets(c).map(x => phrases.get(x))) {
      const last = phraseSets.at(-1);
      const size = last?.reduce((m, x) => m + x.phrases.length, 0);
      if (last && (size + p.phrases.length <= 16 || p.phrases.length < 5)) last.push(p); else phraseSets.push([p]);
    }
    const verbParts = c.verbs.length > 9 && !a1 ? chunks(c.verbs, Math.ceil(c.verbs.length / 2)) : c.verbs.length ? [c.verbs] : [];
    const readParts = a1 ? [c.reading] : chunks(c.reading, 2);
    const heard = c.heard ?? [];
    const again = ch[ci - 3]?.writing[0];   // the first task of three chapters ago comes back
    const writeSteps = [...c.writing.map(id => ({ id })), ...(again ? [{ id: again, again: true }] : [])].map(({ id, ...more }) => {
      const x = writing.get(id);
      return { k: 'write', x: { title: x.title, type: x.type, scenario: x.scenario, template: x.template, answers: x.answers, bank: x.bank ?? [], tip: x.tip }, ...more };
    });

    /* Which dialogue and which story goes with which lesson */
    const slots = [...c.words.map((_, i) => `w${i}`), ...phraseSets.map((_, i) => `p${i}`)];
    const talkAt = new Map();
    const spread = !a1 && level !== 'B2' && c.dialogues.length < c.words.length;
    c.dialogues.slice(0, slots.length).forEach((id, k) => talkAt.set(slots[spread ? Math.floor((k * c.words.length) / c.dialogues.length) : k + (level === 'B2' ? 1 : 0)], id));   // B2: one per chapter, after the first grammar lesson
    const talk = c.dialogues.slice(slots.length);   // still to place: listening and speaking lessons take one each
    const reviews = !a1 && c.words.length > 5 ? 2 : 1;
    const taleAt = new Map();
    // A lesson with its own word order (added later) takes no story, so that the stories stay where they are
    const taleSlots = [...c.grammar.flatMap((g, i) => (g.sections.some(ref => ownOrders[ref]) ? [] : [`g${i}`])), ...(!a1 || readParts.length ? ['rd0'] : []), ...(c.listening.length ? ['l0'] : []), ...(readParts.length > 1 ? ['rd1'] : [])];
    c.stories.forEach((id, k) => {
      const slot = taleSlots[k] ?? `r${(k - taleSlots.length) % reviews}`;
      taleAt.set(slot, [...(taleAt.get(slot) ?? []), id]);
    });
    const tale = (stop, more = {}) => (taleAt.get(stop) ?? []).map(id => ({ k: 'story', s: story(id), ...more }));
    const chat = stop => (talkAt.has(stop) ? [{ k: 'dialog', d: dialogue(talkAt.get(stop)) }] : []);

    const writeParts = a1 ? [writeSteps] : writeSteps.length ? chunks(writeSteps, 2) : [[]];
    const count = {
      w: c.words.length, g: c.grammar.length, v: verbParts.length, p: phraseSets.length, r: reviews, h: heard.length, l: c.listening.length ? 1 : 0,
      rd: Math.max(readParts.length, taleAt.has('rd0') ? 1 : 0), ws: writeParts.length,
    };
    const stops = road(level, count);
    const wordsBefore = stop => stops.slice(0, stops.indexOf(stop)).filter(s => /^w\d/.test(s)).map(s => Number(s.slice(1)));

    const wordLesson = (stop, i) => {
      const l = c.words[i];
      const img = l.words.map(w => word.get(w).img).find(Boolean);
      add(stop, `w${i + 1}`, 'words', l.title, [{ k: 'words', w: l.words }, { k: 'wquiz', w: l.words }, ...chat(stop)], img ? { img } : {});
    };
    const grammarLesson = (stop, i) => {
      const g = c.grammar[i];
      const t = topicOf(ci, i);
      const met = [...ch.slice(0, ci).flatMap(x => x.words.flatMap(l => l.words)), ...c.words.slice(0, i + 1).flatMap(l => l.words)].map(w => word.get(w));
      const drill = { '1.1': [4, 'der'], '2.1': [6, 'der'], '2.2': [4, 'ein'] }[g.sections[0]];
      const qs = t.qs.splice(0, 10 - (drill?.[0] ?? 0)).map(clean);
      if (drill) qs.push(...articleQuestions(met, ...drill, rand));
      for (const ref of g.sections) if (drills[ref]) {
        const [tense, list, n] = drills[ref];
        qs.push(...verbQuestions(list.map(v => metVerbs.get(v)).filter(Boolean), n, tense, verbBank, rand));
      }
      t.asked = qs.filter(q => q.t !== 'verb');
      const videos = t.sections.filter(videoSec).length;
      add(stop, `g${i + 1}`, 'grammar', g.title, [
        { k: 'grammar', sections: t.sections.map(({ title, intro, tables, examples, notes }) => ({ title, intro, tables, examples, notes })) },
        { k: 'quiz', qs, ord: ordersOf(g) },
        ...tale(stop),
      ], videos ? { videos } : {});
    };
    const verbLesson = (stop, i) => {
      const names = verbParts[i];
      const list = names.map(v => verbs.get(v));
      const half = Math.ceil(list.length / 2);
      const card = v => ({ verb: v.verb, meaning: v.meaning, irregular: !!v.irregular, present: v.present, perfekt: v.perfekt['er/sie/es'], ...(level === 'B1' || level === 'B2' ? { praet: v.praeteritum['er/sie/es'] } : {}) });
      const [t1, t2] = VERB_TENSES[level];
      const quiz = part => (t1 === t2 ? verbQuestions(part, 2, t1, verbBank, rand) : [...verbQuestions(part, 1, t1, verbBank, rand), ...verbQuestions(part, 1, t2, verbBank, rand)]);
      const title = names.slice(0, 3).join(', ');
      add(stop, nth('v', i), 'verbs', { en: `Verbs: ${title} …`, de: `Verben: ${title} …` }, [list.slice(0, half), list.slice(half)].filter(p => p.length).flatMap(part => [
        { k: 'verbs', verbs: part.map(card) },
        { k: 'quiz', qs: quiz(part), ord: [] },
      ]));
    };
    const phraseLesson = (stop, i) => {
      const list = phraseSets[i];
      const set = { en: list.map(p => p.en).join(', '), de: list.map(p => p.cat).join(', '), phrases: list.flatMap(p => p.phrases) };
      const short = list.length > 2 ? 'for the exam' : list.map(p => p.en.replace(/\s*(\(\w\d\)|— \w\d Level.*|— Sprechen Teil 1)$/, '')).join(', ');
      add(stop, nth('p', i), 'phrases', { en: list.length > 2 ? `Useful phrases ${short}` : `Useful phrases: ${short}`, de: a1 ? 'Redemittel' : list.length > 2 ? 'Redemittel für die Prüfung' : `Redemittel: ${list.map(p => p.cat.replace(/\s*(\(\w\d\)|— Sprechen Teil 1)$/, '')).join(', ')}` },
        [{ k: 'phrases', set }, { k: 'pquiz', set }, ...chat(stop)]);
    };
    const textQuestions = t => t.questions.map(q => (q.type === 'TF' ? { q: q.q, o: ['Richtig', 'Falsch'], a: q.a ? 0 : 1, e: q.exp } : { q: q.q, o: q.opts, a: q.a, e: q.exp }));
    const readLesson = (stop, i) => {
      const ids = readParts[i] ?? [];
      const steps = [...ids.map(id => { const t = texts.get(id); return { k: 'read', title: t.title, text: t.text, qs: textQuestions(t) }; }), ...tale(stop)];
      const name = ids.length ? texts.get(ids[0]).title : steps[0]?.s.title;
      add(stop, nth('rd', i), 'reading', a1 ? { en: 'Reading practice', de: 'Lesen' } : { en: `Reading: ${name}`, de: `Lesen: ${name}` }, steps, a1 ? { sub: ids.map(id => texts.get(id).title).join(' · ') } : {});
    };
    /** A reading text to listen to: first only heard, then shown with the answers */
    const heardLesson = (stop, i) => {
      const t = texts.get(heard[i]);
      add(stop, nth('h', i), 'listening', { en: `Listening: ${t.title}`, de: `Hören: ${t.title}` }, [listenStep(t.title, [{ turns: readAloud(t.text), qs: textQuestions(t) }])]);
    };
    const listenLesson = stop => {
      const more = !a1 && talk.length > 1 ? [{ k: 'dialog', d: dialogue(talk.shift()) }] : [];
      add(stop, 'l', 'listening', { en: 'Listening practice', de: 'Hören' }, [...c.listening.map(ref => teil(ref, false)), ...more, ...tale(stop, { listen: true })]);
    };
    const speakLesson = (stop, i) => {
      const first = i === 0;
      const extraTalk = first ? talk.splice(0, 1).map(dialogue) : [];
      const role = !first || !c.dialogues.length ? [] : extraTalk.length ? [{ k: 'dialog', d: extraTalk[0] }, { k: 'role', d: extraTalk[0] }] : [{ k: 'role', d: dialogue(c.dialogues[0]) }];
      const say = first && c.speaking ? [{ k: 'speak', x: speaking.get(c.speaking) }] : [];
      add(stop, nth('ws', i), 'speaking', first ? { en: 'Speak and write', de: 'Sprechen und schreiben' } : { en: 'Writing practice', de: 'Schreiben' }, [...role, ...say, ...writeParts[i]]);
    };
    /** Revision in the middle of the chapter (no: first or second one) and the chapter test (no = -1) */
    const reviewStep = (stop, no) => {
      const test = no < 0;
      const met = test ? [] : a1 ? [0, 1] : no ? wordsBefore(stop).filter(i => !wordsBefore('r0').includes(i)) : wordsBefore(stop);
      const mine = test ? own : met.flatMap(i => c.words[i]?.words ?? []);
      const old = older(ci, test ? [[1, 1], [2, 1], [3, 1], [5, 1]] : no ? [[1, 2], [3, 2], [6, 2], [10, 1], [15, 1]] : [[1, 3], [2, 2], [4, 2], [7, 1]]);
      old.forEach(w => inFile.add(w));
      const back = test ? [] : (no ? [ci - 3, ci - 4] : [ci - 1, ci - 2]).filter(x => x >= 0);
      // Own topics first; what is left over comes back later: 1 and 2 chapters on in the
      // revision, 3 chapters on (and in the very last test) in the chapter test
      const sweep = !test ? [] : ci === ch.length - 1 ? ch.map((_, x) => x) : [ci - 3].filter(x => x >= 0);
      const topicNow = a1 || !no ? 0 : c.grammar.length - 1;
      const pool = [
        ...c.grammar.flatMap((_, gi) => (test || gi === topicNow) ? topicOf(ci, gi).qs.splice(0, 4) : []),
        ...back.flatMap(b => ch[b].grammar.flatMap((_, gi) => topicOf(b, gi).qs.splice(0, 2))),
        ...sweep.flatMap(b => ch[b].grammar.flatMap((_, gi) => topicOf(b, gi).qs.splice(0, a1 || ci === ch.length - 1 ? Infinity : 4))),
      ].map(clean);
      // Few new questions left: ask some of the lesson's again
      const enough = test ? 8 : 5;
      if (!a1 && pool.length < enough) {
        const seen = [ci, ...(test ? [ci - 1, ci - 2] : back)].filter(x => x >= 0).flatMap(b => ch[b].grammar.flatMap((_, gi) => shuffle(topicOf(b, gi).asked ?? [], topicOf(b, gi).rand).slice(0, 3)));
        pool.push(...seen.slice(0, enough - pool.length));
      }
      const vs = c.verbs.length ? verbQuestions(shuffle(c.verbs, rand).slice(0, 4).map(v => verbs.get(v)), 1, a1 ? 'present' : VERB_TENSES[level].at(-1), verbBank, rand) : [];
      const qs = [...pool, ...(test || pool.length < 4 ? vs : [])];
      const ord = orders([...new Set([c, ...back.map(b => ch[b])].flatMap(x => x.grammar.flatMap(g => (g.later ? [] : g.order))))], test ? 8 : 5);
      return { k: 'review', w: mine, n: Math.min(mine.length, test ? 10 : 8), old, qs, nq: Math.min(qs.length, test ? 6 : 5), ord, no: Math.min(ord.length, 3), ...(test ? { test: true } : {}) };
    };

    const make = { w: wordLesson, g: grammarLesson, v: verbLesson, p: phraseLesson, rd: readLesson, h: heardLesson, l: listenLesson, ws: speakLesson };
    for (const stop of stops) { const [, kind, i] = stop.match(/^(\D+)(\d+)$/); if (kind !== 'r') make[kind](stop, Number(i)); }
    c.exams.forEach((id, i) => add(`x${i}`, `x${i + 1}`, 'exam', { en: `Listening exam: ${exams.get(id).title.replace('Prüfungssatz', 'set')}`, de: `Hörprüfung: ${exams.get(id).title}` },
      exams.get(id).teile.map(t => teil(`${id}:${t.num}`, true))));
    // The revision stops sit in the middle; stories that found no place go there
    for (let i = 0; i < reviews; i++) add(`r${i}`, nth('r', i), 'review', { en: 'Look back and practise', de: 'Zurückblicken und üben' }, [reviewStep(`r${i}`, i), ...tale(`r${i}`)]);
    add('t', 't', 'test', { en: `Chapter ${ci + 1} test`, de: `Test Kapitel ${ci + 1}` }, [reviewStep('t', -1)]);
    if (talk.length) throw new Error(`Learning path: chapter ${ci + 1} has ${talk.length} dialogue(s) without a lesson`);

    const list = [...stops, ...c.exams.map((_, i) => `x${i}`), 't'].map(s => lessons.get(s)).filter(Boolean);
    if (list.length !== lessons.size) throw new Error(`Learning path: ${lessons.size - list.length} lesson(s) of chapter ${ci + 1} are not on the road`);
    for (const l of list) for (const s of l.steps) if ((s.k === 'quiz' && !s.qs.length && !s.ord.length) || (s.k === 'read' && !s.qs.length)) throw new Error(`Learning path: ${l.id} has an empty quiz`);
    files.push([`${cid}.json`, { id: cid, words: Object.fromEntries([...inFile].map(w => [w, word.get(w)])), lessons: Object.fromEntries(list.map(l => [l.id, l.steps])) }]);
    roadmap.push({ id: cid, icon: c.icon, title: c.title, lessons: list.map(({ steps, ...l }) => ({ ...l, steps: steps.length })) });
  });

  const outDir = path.join(ROOT, 'public/data/path');
  mkdirSync(outDir, { recursive: true });
  for (const [, content] of files) for (const steps of Object.values(content.lessons)) for (const step of steps) (step.qs ?? []).forEach(q => used.questions.add(q.q));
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
  return { topics, files, left, roadmap: roadmapFile };
}

/** Words that say nothing about a question's topic */
const STOP = new Set('the a an is are was of in on to and or for with which what how does do you it this that word words sentence correct german english mean means form use used der die das ein eine ist sind und oder nicht was wie wo welche welcher welches'.split(' '));

export function build() { return LEVELS.map(buildLevel); }
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build();
