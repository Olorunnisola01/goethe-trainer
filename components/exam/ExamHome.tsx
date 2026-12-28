'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Topbar } from '@/components/layout/Topbar';
import { useAuth } from '@/context/AuthContext';
import { useT } from '@/context/LanguageContext';
import { EXAMS, MODULES, MODULE_INFO, PASS, examHref, isModule, readStore, type ExamEntry, type ModuleState } from '@/lib/exam';
import { ExamPlayer } from './ExamPlayer';

/** The list of model exams, or the module named in the address (?exam=b1-1&modul=reading) */
export function ExamPage() {
  const q = useSearchParams();
  const entry = EXAMS.find(x => x.id === q.get('exam'));
  const mod = q.get('modul');
  if (entry && isModule(mod)) return <ExamPlayer key={`${entry.id}/${mod}`} entry={entry} mod={mod} />;
  return <><Topbar title="Modellprüfung B1" /><ExamHome /></>;
}

function ExamHome() {
  const { user, loading } = useAuth();
  const { t } = useT();
  // Kept in the browser only, so it is read once the sign-in is known
  const state = useMemo(() => (loading ? {} : readStore(user?.uid)), [loading, user?.uid]);
  return (
    <div className="ex-home">
      <h1>{t('exam.h1')}</h1>
      <p>{t('exam.intro')}</p>
      <ul className="ex-facts"><li>{t('exam.fact1', { n: PASS })}</li><li>{t('exam.fact2')}</li><li>{t('exam.fact3')}</li></ul>
      {EXAMS.map(x => <Card key={x.id} x={x} state={state} />)}
      <p className="ex-small">{t('exam.own')}</p>
    </div>
  );
}

function Card({ x, state }: { x: ExamEntry; state: Record<string, ModuleState> }) {
  const { t } = useT();
  const passed = MODULES.filter(m => (state[`${x.id}/${m}`]?.best ?? 0) >= PASS).length;
  return (
    <section className="ex-card">
      <header><h2>{t('exam.title', { n: x.no })}</h2><span>{t('exam.modulesPassed', { n: passed })}</span></header>
      <p lang="de">{x.topics}</p>
      <div className="ex-mods">
        {MODULES.map(m => {
          const s = state[`${x.id}/${m}`];
          const info = MODULE_INFO[m];
          const going = s?.run && !s.run.done;
          return (
            <Link key={m} href={examHref(x.id, m)} className={s?.best === undefined ? '' : s.best >= PASS ? 'ok' : 'no'}>
              <span className="ex-mod-icon">{info.icon}</span>
              <span className="ex-mod-text"><b lang="de">{info.de}</b><small>{t(`exam.info.${m}`)}</small></span>
              <span className="ex-mod-go">{s?.best !== undefined && <b>{s.best} / 100</b>}<i>{t(going ? 'exam.continue' : s?.run?.done ? 'exam.see' : 'exam.start')} →</i></span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
