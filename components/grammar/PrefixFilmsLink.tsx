import Link from 'next/link';

/* Shown under the separable verbs in the learning path: the way to the films in the grammar book. */
export function PrefixFilmsLink() {
  return (
    <Link className="pf-link" href="/grammatik?lesson=5.5-films">
      <span aria-hidden="true">🧩</span>
      <span><b>Want more? The 12 prefixes, one by one</b>Slow films in the grammar book: an-, aus-, auf- and nine more. Your place in this lesson is kept.</span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}
