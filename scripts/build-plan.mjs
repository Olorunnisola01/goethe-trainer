/* Extra practice for the study plan ("Lernplan"). Runs after build-path.mjs, before
   `npm run dev` and `npm run build`; by hand:
     node scripts/build-plan.mjs

   In:   scripts/path/<level>.json, lib/path/<level>.json   chapters and lessons of the learning path
         public/data/*.json                                 what the practice pages offer
   Out:  lib/plan/data.json   per level: its size, and the extra practice of each chapter

   The learning path already holds every word, story and dialogue. Extra practice is what
   it leaves out (writing tasks, B2 reading texts) and the quizzes about its topics.
   `after` names the lesson that has to come first; without it the practice comes just
   before the chapter test. */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8'));
const data = f => read(`public/data/${f}`);
const link = (page, q) => `/ueben/${page}?${new URLSearchParams(q)}`;

const LEVELS = ['A1', 'A2', 'B1', 'B2'];
const gramQuiz = data('gramquiz.json'), order = data('sentence_order.json'), verbQuiz = data('verbquiz.json');
const phrases = data('redemittel.json'), exams = data('listen_exams.json'), writing = data('write.json'), texts = data('read.json');

/** Chapters of the grammar page, by the number their lessons start with: name in the quiz, German name */
const GRAMMAR = [
  ['Alphabet', 'Alphabet und Aussprache'], ['Nouns', 'Nomen'], ['Articles', 'Artikel'], ['Pronouns', 'Pronomen'], ['Adjectives', 'Adjektive'],
  ['Verbs', 'Verben'], ['Adverbs', 'Adverbien'], ['Prepositions', 'Präpositionen'], ['Conjunctions', 'Konjunktionen'], ['Question Words', 'Fragewörter'],
  ['Particles', 'Partikeln'], ['Numerals', 'Zahlen'], ['Interjections', 'Interjektionen'], ['Sentence Structure', 'Satzbau'], [],
  ['Konjunktiv II', 'Konjunktiv II'], ['Passiv', 'Passiv'], ['Nebensätze', 'Nebensätze'], ['Partizipialkonstruktionen', 'Partizipialkonstruktionen'],
  ['Konnektoren', 'Konnektoren'], ['Indirekte Rede', 'Indirekte Rede'],
];
/** Phrase topics that are spelled without umlauts in the data */
const PHRASES = { 'Begruessen und Verabschieden': 'Begrüßen und Verabschieden', 'Im Cafe und Restaurant': 'Im Café und Restaurant', 'Kleines Gespraech (Small Talk)': 'Small Talk' };
const listOf = x => (x == null ? [] : [x].flat());
const count = (list, ok) => list.reduce((n, x) => n + (ok(x) ? 1 : 0), 0);

const out = {};
for (const level of LEVELS) {
  const lv = level.toLowerCase();
  const plan = read(`scripts/path/${lv}.json`), road = read(`lib/path/${lv}.json`);
  const used = key => new Set(plan.chapters.flatMap(c => listOf(c[key])));
  const chapters = plan.chapters.map((c, i) => {
    const { id, title, lessons } = road.chapters[i];
    const has = l => lessons.some(x => x.id === l);
    const list = [];
    const add = (key, skill, de, en, min, href, after) => list.push({ id: `${id}-${key}`, skill, de, en, min, href, ...(after && has(after) ? { after } : {}) });

    // The grammar of the chapter: one quiz about its first topic with enough questions, one round of word order
    const topics = c.grammar.map((g, n) => ({ lesson: `${id}-g${n + 1}`, name: GRAMMAR[parseInt(g.sections[0], 10)] ?? [], order: listOf(g.order) }));
    const quiz = topics.find(t => count(gramQuiz, q => q.level === level && q.ch === t.name[0]) >= 5);
    if (quiz) add('xg', 'grammar', `Grammatik-Quiz: ${quiz.name[1]}`, '10 questions about this grammar', 6, link('grammatik-quiz', { level, chapter: quiz.name[0] }), quiz.lesson);
    const words = topics.flatMap(t => t.order.map(topic => {
      const at = [...LEVELS].slice(0, LEVELS.indexOf(level) + 1).reverse().find(l => count(order, o => o.level === l && o.topic === topic) >= 10);
      return at && { topic, at, lesson: t.lesson };
    })).find(Boolean);
    if (words) add('xo', 'grammar', `Satzstellung: ${words.topic}`, 'Put the words in the right order', 7, link('satzstellung', { level: words.at, topic: words.topic }), words.lesson);

    if (c.verbs?.length && count(verbQuiz, q => q.level === level)) add('xv', 'verbs', `Verb-Quiz ${level}`, '10 questions about verb forms', 6, link('verb-quiz', { level }), `${id}-v`);
    const set = listOf(c.phrases).find(cat => count(phrases, p => p.level === level && p.cat === cat));
    if (set) add('xp', 'phrases', `Redemittel-Quiz: ${(PHRASES[set] ?? set).replace(/\s*(\(\w\d\)|— Sprechen Teil 1)$/, '')}`, 'What do these phrases mean?', 4, link('redemittel-quiz', { level, cat: set }), `${id}-p`);
    add('xw', 'words', `Vokabel-Quiz: ${title.de}`, 'All words of this chapter, with pictures', 8, link('quiz', { chapter: id }));
    return { id, list, add };
  });

  /** Material that belongs to no chapter is spread evenly over the level */
  const spread = (list, put) => list.forEach((x, k) => put(chapters[Math.floor(((k + 0.5) * chapters.length) / list.length)], x));
  const done = { writing: used('writing'), reading: used('reading') };
  // Second versions of the writing tasks: one chapter after the first version, so that something has to be remembered
  const first = new Map(writing.map(w => [w.title, w.id]));
  const spare = writing.filter(w => w.level === level && !done.writing.has(w.id)).map(w => {
    const title = w.title.replace(/ - Variante 2$/, '');
    return { id: w.id, title, again: title !== w.title, at: plan.chapters.findIndex(c => listOf(c.writing).includes(first.get(title))) };
  });
  const write = (c, w) => c.add(`x${w.id}`, 'speaking', `Schreiben: ${w.title}`, w.again ? 'A second version of this writing task' : 'Another writing task', level === 'B1' ? 12 : 9, link('schreiben', { id: w.id }), `${c.id}-ws`);
  spare.filter(w => w.at >= 0).forEach(w => write(chapters[Math.min(w.at + 1, chapters.length - 1)], w));
  spread(spare.filter(w => w.at < 0), write);
  spread(texts.filter(t => t.level === level && !done.reading.has(t.id)), (c, t) => c.add(`x${t.id}`, 'reading', `Lesen: ${t.title}`, 'Another text with questions', 7, link('lesen', { id: t.id }), `${c.id}-rd`));
  // A listening set whose parts were practised one by one: now the whole set, in the chapter of its last part
  for (const e of exams.filter(x => x.level === level)) {
    const at = plan.chapters.findLastIndex(c => listOf(c.listening).some(ref => ref.startsWith(`${e.id}:`)));
    if (at >= 0) chapters[at].add(`x${e.id}`, 'listening', `Hören: ${e.title}`, 'A complete listening test, as in the exam', 10, link('hoeren', { id: e.id }), `${chapters[at].id}-l`);
  }

  out[level] = {
    chapters: road.chapters.length, lessons: road.counts.lessons, words: road.counts.words,
    min: road.chapters.flatMap(c => c.lessons).reduce((n, l) => n + l.min, 0),
    extra: Object.fromEntries(chapters.map(c => [c.id, c.list])),
  };
  const all = chapters.flatMap(c => c.list);
  console.log(`study plan ${level}: ${all.length} extra practices, about ${Math.round(all.reduce((n, x) => n + x.min, 0) / 60)} hours`);
}
mkdirSync(path.join(ROOT, 'lib/plan'), { recursive: true });
writeFileSync(path.join(ROOT, 'lib/plan/data.json'), JSON.stringify(out, null, 1) + '\n');
