/** The sentences of a story, in order. "Mrs. Berger" and "“Are you there?” she asks" stay together.
    The recordings of the stories have one time for each of these sentences (audio-stories.json):
    after a change here or in stories.json check them with scripts/check-stories.mjs.
    (No lookbehind in the patterns: older iPhones cannot read it.) */
export function storySentences(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/\n\s*\n/)) {
    const t = part.replace(/\s+/g, ' ').trim();
    const end = /[.!?…]+["'“”’»)\]]* (?=["'„“‘«([]?[A-ZÄÖÜ0-9])/g;
    let from = 0;
    for (let m = end.exec(t); m; m = end.exec(t)) {
      const s = t.slice(from, m.index + m[0].length - 1);
      if (/(^|[^A-Za-zÄÖÜäöüß0-9])(Mr|Mrs|Ms|Dr|Prof|St|Nr|ca|bzw|usw|z\. ?B|\d{1,2})\.$/.test(s)) continue;
      if (/[?!]”$/.test(s) && /^[A-Z]\w+ (says|asks|calls|said|asked|called|whispers|cries|thinks|shouts)\b/.test(t.slice(m.index + m[0].length))) continue;
      out.push(s);
      from = m.index + m[0].length;
    }
    if (from < t.length) out.push(t.slice(from));
  }
  return out;
}
