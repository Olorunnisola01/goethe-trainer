import type { CSSProperties } from 'react';
import type { Level } from './GroupPicker';
import s from './quiz.module.css';

/* Line icons of the vocab quiz: one stroke style, in the colour of the text around them */
const ICONS = {
  speaker: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z M15.5 9a4.2 4.2 0 0 1 0 6 M18 6.5a7.8 7.8 0 0 1 0 11',
  pause: 'M9 6v12 M15 6v12',
  play: 'M8 5.5v13l10.5-6.5z',
  check: 'M5.5 12.5l4 4 9-9.5',
  cross: 'M7 7l10 10 M17 7L7 17',
  next: 'M5 12h13.5 M13 6.5l5.5 5.5-5.5 5.5',
  sliders: 'M4 8h8 M18 8h2 M4 16h2 M12 16h8 M15 5.5v5 M9 13.5v5',
  share: 'M12 15V4.5 M8 8l4-3.5L16 8 M5 13v6h14v-6',
  parts: 'M4 5h7v5.5H4z M13 13.5h7V19h-7z M4 13.5h5.5V19H4z M13.5 5H20v5.5h-6.5z',
  bulb: 'M9.5 18h5 M10.5 21h3 M8.6 14.6A6 6 0 1 1 15.4 14.6c-.6.5-.9 1.1-.9 1.9h-5c0-.8-.3-1.4-.9-1.9z',
  down: 'M6 9.5l6 6 6-6',
  friends: 'M9 11a3.3 3.3 0 1 0 0-6.6A3.3 3.3 0 0 0 9 11z M3 19.5c.5-3.3 2.9-5 6-5s5.5 1.7 6 5 M15.8 4.8a3.3 3.3 0 0 1 0 5.9 M18 15c1.7.7 2.7 2.2 3 4.5',
} as const;

export function Icon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d={ICONS[name]} />
    </svg>
  );
}

/** "A1", or "A1 · Familie", in the colour of the level */
export function LevelTag({ level, text }: { level: Level; text?: string }) {
  const c = level.toLowerCase();
  return (
    <span className={s.tag} style={{ '--lv': `var(--${c})`, '--lv-bg': `var(--${c}-bg)`, '--lv-bd': `var(--${c}-bd)` } as CSSProperties}>
      {level}{text && ` · ${text}`}
    </span>
  );
}

/** Progress of the running quiz: one coloured step per question, or a plain bar when there are many */
export function QuizProgress({ total, index, results }: { total: number; index: number; results: boolean[] }) {
  const label = { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': results.length } as const;
  if (total > 20) return <div className={s.bar} {...label}><i style={{ width: `${(results.length / total) * 100}%` }} /></div>;
  return (
    <div className={s.steps} {...label}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < results.length ? (results[i] ? s.ok : s.no) : i === index ? s.now : undefined} />
      ))}
    </div>
  );
}

/** Result in percent; the numbers behind it stand beside the ring, where long ones have room */
export function ScoreRing({ score, total }: { score: number; total: number }) {
  const share = total ? score / total : 0;
  const around = 2 * Math.PI * 44;
  const cap = share < 1 ? 9 : 0;   // the round ends of the line reach beyond it: without this 95 % looks closed
  const tone = share >= 0.8 ? 'var(--green)' : share >= 0.5 ? 'var(--blue)' : 'var(--amber)';
  return (
    <div className={s.ring} style={{ '--tone': tone } as CSSProperties}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" />
        {score > 0 && <circle className={s.val} cx="50" cy="50" r="44" strokeDasharray={`${Math.max(around * share - cap, .1)} ${around}`} strokeDashoffset={-cap / 2} />}
      </svg>
      <div><span>{score < total ? Math.min(99, Math.round(share * 100)) : 100}<small>%</small></span></div>
    </div>
  );
}
