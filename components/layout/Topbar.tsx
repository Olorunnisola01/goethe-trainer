'use client';

import { Suspense, useState } from 'react';
import { PlanBack, PlanTick } from '@/components/plan/PlanReturn';
import { PronunciationPanel } from '@/components/pronunciation/PronunciationPanel';

interface TopbarProps {
  title: string;
  children?: React.ReactNode;
  /** Pages that are English in every language of the site */
  english?: boolean;
}

export function Topbar({ title, children, english }: TopbarProps) {
  const [pronOpen, setPronOpen] = useState(false);

  return (
    <>
      <header className="topbar" style={{
        position: 'sticky',
        top: 0,
        zIndex: 40,
        background: 'var(--topbar-bg)',
        borderBottom: '1px solid var(--border)',
        padding: '10px 32px',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
      }}>
        <Suspense><PlanBack /></Suspense>
        <h1 className="topbar-title" style={{
          fontFamily: 'var(--font-lora, Lora), serif',
          fontSize: 16,
          fontWeight: 600,
          color: 'var(--ink)',
          flex: 1,
          margin: 0,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {title}
        </h1>
        <Suspense><PlanTick /></Suspense>
        {children}
        <button
          type="button"
          className="topbar-ai-btn"
          onClick={() => window.dispatchEvent(new CustomEvent('open-ai-tutor'))}
          title={english ? 'Open the AI tutor' : 'AI Tutor öffnen'}
          aria-label={english ? 'Open the AI tutor' : 'AI Tutor öffnen'}
        >
          🤖 AI
        </button>
        <button
          className="topbar-aussprache-btn"
          onClick={() => setPronOpen(true)}
          style={{
            padding: '5px 12px',
            fontSize: 12,
            fontWeight: 600,
            borderRadius: 8,
            border: '1px solid var(--green-bd)',
            background: 'var(--green-bg)',
            color: 'var(--green)',
            cursor: 'pointer',
            fontFamily: 'inherit',
            transition: 'all .15s',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = 'var(--green)';
            e.currentTarget.style.color = '#fff';
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'var(--green-bg)';
            e.currentTarget.style.color = 'var(--green)';
          }}
        >
          🔊 {english ? 'Pronunciation' : 'Aussprache'}
        </button>
      </header>

      <PronunciationPanel open={pronOpen} onClose={() => setPronOpen(false)} />
    </>
  );
}
