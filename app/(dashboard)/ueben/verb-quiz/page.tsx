import type { Metadata } from 'next';
import { Topbar } from '@/components/layout/Topbar';
import { VerbQuizClient } from './VerbQuizClient';
import { DATA_COUNTS, deNum } from '@/lib/dataCounts';

export const metadata: Metadata = {
  title: 'Verb-Konjugations-Quiz · A1–B1',
  description: `${deNum(DATA_COUNTS.verbQuiz)} Fragen zur Verbkonjugation (${deNum(DATA_COUNTS.verbs)} Verben) auf A1, A2 und B1: Multiple Choice und Lückentext.`,
};

export default function VerbQuizPage() {
  return (
    <>
      <Topbar title="Verb-Konjugations-Quiz" />
      <VerbQuizClient />
    </>
  );
}
