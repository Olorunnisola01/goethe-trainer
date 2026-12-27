import { useCallback, useRef, type ReactNode } from 'react';
import { JumpButton, LessonVideo, type LessonPlayer } from './LessonVideo';
import { lessonVideoOf, plainText } from '@/lib/lessonVideos';

/* One section of the grammar book: introduction, tables, examples and notes.
   Used by the grammar page and by the grammar lessons of the learning path.
   A section with a video shows it first, and each sentence that is spoken in it
   gets a small ▶ that plays that moment. */

export interface GrammarSection {
  title: string;
  intro: string;
  tables: string[][][];
  examples: (string | { de: string; en: string })[];
  notes?: string[];
}

/* ─── Markdown → JSX ─── */
function renderMd(text: string): ReactNode {
  const parts: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*/g;
  let last = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(<span key={k++}>{text.slice(last, m.index)}</span>);
    if (m[1] !== undefined) parts.push(<strong key={k++} style={{ fontWeight: 600, color: 'var(--blue)' }}>{m[1]}</strong>);
    else parts.push(<em key={k++}>{m[2]}</em>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(<span key={k++}>{text.slice(last)}</span>);
  return <>{parts}</>;
}

/* ─── Intro: paragraphs per line, "- " lines become a bullet list ─── */
function GIntro({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let items: string[] = [];
  const flush = () => {
    if (!items.length) return;
    blocks.push(
      <ul key={blocks.length} style={{ margin: 0, paddingLeft: 20 }}>
        {items.map((it, i) => <li key={i}>{renderMd(it)}</li>)}
      </ul>
    );
    items = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[-•]\s+/.test(line)) { items.push(line.replace(/^[-•]\s+/, '')); continue; }
    flush();
    blocks.push(<p key={blocks.length} style={{ margin: 0 }}>{renderMd(line)}</p>);
  }
  flush();
  return <div className="g-intro" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{blocks}</div>;
}

/* ─── Grammar table ─── */
function GTable({ table, jump }: { table: string[][]; jump: (text: string) => ReactNode }) {
  if (!table?.length) return null;
  const [head, ...rows] = table;
  return (
    <div className="g-tw">
      <table className={head.length < 3 ? 'g-tbl two' : 'g-tbl'}>
        <thead>
          <tr>{head.map((c, i) => <th key={i}>{c.replace(/\*\*/g, '')}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((c, ci) => <td key={ci}>{ci === 0 && jump(row.join(' '))}{renderMd(c)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GrammarBody({ section, start, next, onNext }: {
  section: GrammarSection;
  /** Start the video at this second (see LessonVideo). */
  start?: { t: number; key: number };
  /** Name of the next video and how to open it. */
  next?: string;
  onNext?: () => void;
}) {
  const video = lessonVideoOf(section.title);
  const player = useRef<LessonPlayer>(null);
  const play = useCallback((t: number) => player.current?.play(t), []);
  const jump = (text: string) => {
    const t = video?.at[plainText(text)];
    return t === undefined ? null : <JumpButton at={t} onJump={play} />;
  };
  return (
    <>
      {video && <LessonVideo video={video} ref={player} start={start} next={next} onNext={onNext} />}
      {section.intro && <GIntro text={section.intro} />}
      {section.tables?.map((tbl, ti) => <GTable key={ti} table={tbl} jump={jump} />)}
      {section.examples?.length > 0 && (
        <div className="g-exs">
          {section.examples.map((ex, ei) =>
            typeof ex === 'string' ? (
              <div key={ei} className="g-ex">
                {jump(ex)}
                <div className="g-ex-de" style={{ fontStyle: 'normal' }}>{renderMd(ex)}</div>
              </div>
            ) : (
              <div key={ei} className="g-ex">
                {jump(ex.de)}
                <div className="g-ex-de">{renderMd(ex.de)}</div>
                <div style={{ color: 'var(--muted)', flexShrink: 0, fontSize: 11.5, paddingTop: 2 }}>→</div>
                <div className="g-ex-en">{renderMd(ex.en)}</div>
              </div>
            )
          )}
        </div>
      )}
      {section.notes && section.notes.length > 0 && (
        <div
          className="g-notes"
          style={{
            marginTop: 12, padding: '10px 14px', borderRadius: 8,
            background: 'var(--amber-bg)', border: '1px solid var(--amber-bd)',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: 'var(--amber)', marginBottom: 6 }}>
            💡 Merke · Remember
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, lineHeight: 1.65, color: 'var(--ink2)' }}>
            {section.notes.map((n, ni) => <li key={ni}>{renderMd(n)}</li>)}
          </ul>
        </div>
      )}
    </>
  );
}
