import type { Metadata } from 'next';
import { Topbar } from '@/components/layout/Topbar';
import { SchreibenClient } from './SchreibenClient';
import { DATA_COUNTS } from '@/lib/dataCounts';

export const metadata: Metadata = {
  title: `Schreibübungen · ${DATA_COUNTS.writing} Lückentexte`,
  description: `${DATA_COUNTS.writing} geführte Lückentexte für A1, A2, B1 und B2: E-Mails, Briefe, Essays und mehr.`,
};

export default function SchreibenPage() {
  return (
    <>
      <Topbar title="Schreibübungen" />
      <SchreibenClient />
    </>
  );
}
