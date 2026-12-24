/* ──────────────────────────────────────────────────────────────────────────
   speechText.ts — turn written study notation into text that sounds right
   when read aloud, so a learner can follow by ear alone.

     der/die Angestellte     → der Angestellte oder die Angestellte
     dein / deine            → dein oder deine
     Lehrer/in               → Lehrer oder Lehrerin
     die Leute (Pl.)         → die Leute, Plural
     z. B.                   → zum Beispiel
     Partizip II             → Partizip zwei
     Goodbye (formal)        → Goodbye, formal
     he/she, sb, sth         → he or she, somebody, something
     Urgent(ly)              → Urgent or urgently

   Units such as km/h are left alone. Applied by every speak function.
   ────────────────────────────────────────────────────────────────────────── */

export type SpeechLang = 'de' | 'en';

const L = 'A-Za-zÄÖÜäöüß';

export function toSpeech(text: string, lang: SpeechLang): string {
  if (!text) return text;
  const or = lang === 'de' ? 'oder' : 'or';
  let s = text;

  if (lang === 'de') {
    s = s
      .replace(/\bz\.\s?B\./g, 'zum Beispiel')
      .replace(/\bu\.\s?a\./g, 'unter anderem')
      .replace(/\bd\.\s?h\./g, 'das heißt')
      .replace(/\(Pl\.\)/g, '(Plural)')
      .replace(/\b(Partizip|Konjunktiv)\s+II\b/g, '$1 zwei')
      .replace(/\b(Partizip|Konjunktiv)\s+I\b/g, '$1 eins')
      // der/die/das Beste → der Beste, die Beste oder das Beste
      .replace(new RegExp(`\\b(der|die|das)/(der|die|das)/(der|die|das) ([${L}]+)`, 'g'),
        (_m, a, b, c, n) => `${a} ${n}, ${b} ${n} ${or} ${c} ${n}`)
      // der/die Angestellte → der Angestellte oder die Angestellte
      .replace(new RegExp(`\\b(der|die|das|ein|eine|einen)/(der|die|das|ein|eine|einen) ([${L}]+)`, 'g'),
        (_m, a, b, n) => `${a} ${n} ${or} ${b} ${n}`)
      // Lehrer/in, Kolleg/innen → Lehrer oder Lehrerin
      .replace(new RegExp(`([${L}]{2,})/(in|innen)\\b`, 'g'), (_m, w, suf) => `${w} ${or} ${w}${suf}`)
      .replace(new RegExp(`([${L}]{2,})\\*(in|innen)\\b`, 'g'), (_m, w, suf) => `${w} ${or} ${w}${suf}`);
  } else {
    s = s
      .replace(/\be\.g\./gi, 'for example')
      .replace(/\bi\.e\./gi, 'that is')
      .replace(/\bsb\b/g, 'somebody')
      .replace(/\bsth\b/g, 'something')
      // Urgent(ly), Home(land) → Urgent or urgently, Home or homeland
      .replace(/([A-Za-z]{2,})\(([a-z]+)\)/g, (_m, w, end) => `${w} or ${w.toLowerCase()}${end}`);
  }

  s = s
    // three or more alternatives: andere / anderer / anderes → andere, anderer oder anderes
    .replace(/[^/]+(?:\s+\/\s+[^/]+){2,}/g, chain => {
      const p = chain.split(/\s+\/\s+/);
      return `${p.slice(0, -1).join(', ')} ${or} ${p[p.length - 1]}`;
    })
    // word / word and word/word (both sides at least two letters, so km/h stays)
    .replace(/\s+\/\s+/g, ` ${or} `)
    .replace(new RegExp(`([${L}]{2,})/(?=[${L}]{2,})`, 'g'), `$1 ${or} `)
    // a note in brackets at the end becomes a short spoken aside; mid-sentence the brackets just go
    .replace(/\s*\(([^()]*)\)\s*([.!?]?)\s*$/, (_m, inner, end) => (inner.trim() ? `, ${inner.trim()}${end}` : end))
    .replace(/\(([^()]*)\)/g, '$1')
    .replace(/[()]/g, ' ')
    // prefix / suffix hyphens (Bio-, -weise) are not read as "minus" or "Strich"
    .replace(new RegExp(`([${L}])-(?=[\\s,.;:!?]|$)`, 'g'), '$1')
    .replace(new RegExp(`(^|[\\s,(])-(?=[${L}])`, 'g'), '$1')
    .replace(/\s+\+\s+/g, lang === 'de' ? ' plus ' : ' plus ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.!?])/g, '$1')
    .trim();
  return s;
}
