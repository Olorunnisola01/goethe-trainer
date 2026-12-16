import type { Metadata } from 'next';
import { Topbar } from '@/components/layout/Topbar';
import { KonjugationClient } from './KonjugationClient';
import { DATA_COUNTS, deNum } from '@/lib/dataCounts';

export const metadata: Metadata = {
  title: 'Konjugation · A1–B1',
  description: `${deNum(DATA_COUNTS.verbs)} deutsche Verben mit Konjugationstabellen (Präsens, Präteritum, Perfekt) und Vorlese-Funktion für A1, A2 und B1.`,
};

export default function KonjugationPage() {
  return (
    <>
      <Topbar title="Konjugation" />
      <KonjugationClient />
    </>
  );
}
