/** The letter some questions carry in the option itself: "b) Im Flur" */
const LETTER = /^[a-z]\)\s*/;

/**
 * The question with its answer options in a new random order. `a` keeps
 * pointing at the right answer, and options with their own letter get the
 * letter of their new place.
 */
export function shuffleOptions<Q extends { opts: string[]; a: number }>(q: Q): Q {
  const order = q.opts.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const lettered = q.opts.every(o => LETTER.test(o));
  const opts = order.map((from, to) =>
    lettered ? `${String.fromCharCode(97 + to)}) ${q.opts[from].replace(LETTER, '')}` : q.opts[from]);
  return { ...q, opts, a: order.indexOf(q.a) };
}
