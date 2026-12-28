import { useRef, type ReactNode } from 'react';
import { articleFrom, type WordNote } from '@/lib/wordNotes';
import { Icon } from './QuizParts';
import s from './wordnote.module.css';

/** **bold** marks German words inside the English text */
const withGerman = (text: string) => text.split('**').map((part, i) => (i % 2 ? <b key={i} lang="de">{part}</b> : part));

/* The folded explanation under an answered quiz question */
export function WordNotePanel({ word, note, de, en, open, onToggle, onSpeak, children }: {
  word: string;
  note: WordNote;
  de?: string;
  en?: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  onSpeak: (sentence: string) => void;
  /** Button to go on, shown below the open explanation */
  children?: ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  const article = articleFrom(word, note);
  const toggle = () => {
    onToggle(!open);
    if (!open) setTimeout(() => box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 240);
  };
  return (
    <section ref={box} className={`${s.note}${open ? ` ${s.open}` : ''}`} data-word-note>
      <button type="button" className={s.head} onClick={toggle} aria-expanded={open} aria-controls="word-note">
        <span className={s.badge}><Icon name={note.p ? 'parts' : 'bulb'} size={20} /></span>
        <span className={s.titles}>
          <b>{note.p ? 'How this word is built' : 'Remember this word'}</b>
          <small lang={note.p ? 'de' : 'en'}>{note.p ? note.p.map(([part]) => part.replace(/^(der|die|das) /, '')).join(' + ') : 'A short tip and an example'}</small>
        </span>
        <span className={s.chev}><Icon name="down" size={20} /></span>
      </button>

      <div className={s.fold} id="word-note" inert={!open}>
        <div>
          <div className={s.body}>
            {note.p && (
              <ol className={s.parts}>
                {note.p.map(([part, meaning], i) => (
                  <li key={i} className={article && i === note.p!.length - 1 ? s.last : undefined}><b lang="de">{part}</b><span>{meaning}</span></li>
                ))}
              </ol>
            )}
            {(note.l || article) && (
              <dl className={s.facts}>
                {note.l && <div><dt>Word for word</dt><dd>{note.l}</dd></div>}
                {article && <div><dt>Article</dt><dd>The last part decides: <b lang="de">{article.last}</b>, so <b lang="de">{word}</b>.</dd></div>}
              </dl>
            )}
            <p className={s.text}>{withGerman(note.n)}</p>
            {de && (
              <div className={s.example}>
                <button type="button" onClick={() => onSpeak(de)} title="Listen to the sentence" aria-label="Listen to the sentence"><Icon name="speaker" size={18} /></button>
                <p><b lang="de">{de}</b>{en}</p>
              </div>
            )}
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
