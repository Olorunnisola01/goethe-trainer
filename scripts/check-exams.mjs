/* Checks the model exams in public/data/exams against the form of the
   Goethe-Zertifikat B1: number of tasks per part, answers inside the options,
   mixed answer positions, and quotes that really stand in the text.

     node scripts/check-exams.mjs                                             */

import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(import.meta.dirname, '..', 'public', 'data', 'exams');
const words = s => s.trim().split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length;
let failed = 0;

for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const raw = fs.readFileSync(path.join(dir, file), 'utf8');
  const x = JSON.parse(raw);
  const bad = [];
  const need = (ok, text) => { if (!ok) bad.push(text); };
  const letters = [0, 0, 0], yes = [0, 0];

  const item = (i, where, source) => {
    need(i.q || i.text, `${where}: no question`);
    need(i.e, `${where}: no explanation`);
    if (i.o) {
      need(i.o.length === 3 && new Set(i.o).size === 3, `${where}: needs three different options`);
      need(i.a >= 0 && i.a < 3, `${where}: answer outside the options`);
      letters[i.a]++;
    } else if (typeof i.a === 'boolean') yes[+i.a]++;
    if (i.ev) need(source.includes(i.ev), `${where}: quote is not in the text: ${i.ev}`);
    else need(i.a === -1, `${where}: no quote`);
  };

  // Reading: 6, 6, 7, 7, 4
  const read = x.reading.parts;
  const itemsOf = p => p.items ?? p.texts.flatMap(t => t.items);
  need(read.map(p => itemsOf(p).length).join() === '6,6,7,7,4', `reading: tasks per part ${read.map(p => itemsOf(p).length)}`);
  need(read.reduce((n, p) => n + p.min, 0) === x.reading.min, 'reading: minutes do not add up');
  read.forEach((p, n) => {
    p.texts?.forEach(t => t.items.forEach((i, k) => item(i, `reading ${n + 1}, ${t.title}, ${k + 1}`, t.paras.join('\n'))));
    if (p.kind === 'ads') {
      need(p.ads.length === 10, 'reading 3: needs ten ads');
      need(p.items.filter(i => i.a === -1).length === 1, 'reading 3: exactly one person has no ad');
      const used = p.items.map(i => i.a).filter(a => a >= 0);
      need(new Set(used).size === used.length, 'reading 3: an ad is used twice');
      p.items.forEach((i, k) => item(i, `reading 3, ${k + 1}`, i.a >= 0 ? p.ads[i.a].text : ''));
    }
    if (p.kind === 'yn') p.items.forEach((i, k) => item(i, `reading 4, ${k + 1}`, i.text));
  });

  // Listening: 10, 5, 7, 8, heard twice, once, once, twice
  const hear = x.listening.parts;
  need(hear.map(p => p.recs.flatMap(r => r.items).length).join() === '10,5,7,8', 'listening: tasks per part');
  need(hear.map(p => p.plays).join() === '2,1,1,2', 'listening: number of plays');
  const ids = [];
  const people = [0, 0, 0];
  hear.forEach((p, n) => p.recs.forEach(r => {
    ids.push(r.id);
    r.items.forEach((i, k) => {
      const source = p.people ? r.lines.filter(l => l.who === p.people[i.a]).map(l => l.t).join('\n') : r.lines.map(l => l.t).join('\n');
      item(i, `listening ${n + 1}, ${r.id}, ${k + 1}`, source);
      if (p.people) people[i.a]++;
    });
  }));

  // Writing and speaking
  need(x.writing.tasks.map(t => t.points).join() === '40,40,20', 'writing: points per task');
  x.writing.tasks.forEach((t, n) => {
    const count = words(t.model);
    need(count >= t.words * .9 && count <= t.words * 1.45, `writing ${n + 1}: model text has ${count} words`);
  });
  need(x.speaking.plan.list.length === 4, 'speaking 1: four points');
  need(x.speaking.talk.slides.length === 5 && x.speaking.talk.topics.length === 2, 'speaking 2: two topics, five slides');
  x.speaking.talk.topics.forEach(t => need(t.model.length === 5, `speaking 2: model for ${t.title}`));
  ids.push(...x.speaking.plan.turns.map(t => t.id), x.speaking.react.rec.id, ...x.speaking.talk.topics.flatMap(t => t.ask.map(a => a.id)));
  need(new Set(ids).size === ids.length, 'two recordings with the same name');
  need(!/[—]/.test(raw), 'em dash in the text');

  const spoken = [...hear.flatMap(p => p.recs), x.speaking.react.rec].flatMap(r => r.lines.map(l => l.t))
    .concat(x.speaking.plan.turns.map(t => t.t), x.speaking.talk.topics.flatMap(t => t.ask.map(a => a.t)));
  console.log(`${file}: ${bad.length ? 'NOT OK' : 'ok'} · answers a/b/c ${letters.join('/')} · wrong/right ${yes.join('/')} · who ${people.join('/')}`);
  console.log(`  words, reading: ${read.map(p => p.ads ? p.ads.reduce((n, a) => n + words(a.title + ' ' + a.text), 0) : p.texts ? p.texts.map(t => words(t.paras.join(' '))).join('+') : p.items.map(i => words(i.text)).join('+')).join(' | ')}`);
  console.log(`  words, listening: ${hear.map(p => p.recs.map(r => words(r.lines.map(l => l.t).join(' '))).join('+')).join(' | ')} · models: ${x.writing.tasks.map(t => words(t.model)).join('/')} · to record: ${spoken.length} texts, ${spoken.join('').length} characters`);
  bad.forEach(b => console.log('  ✗', b));
  failed += bad.length;
}
process.exit(failed ? 1 : 0);
