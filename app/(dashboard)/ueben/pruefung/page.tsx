import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Topbar } from '@/components/layout/Topbar';
import { ExamPage } from '@/components/exam/ExamHome';

export const metadata: Metadata = {
  title: 'Modellprüfung B1',
  description: 'Ganze Modellprüfungen im Format des Goethe-Zertifikats B1: Lesen, Hören, Schreiben und Sprechen mit Zeit und Punkten.',
};

// Exam and module are in the address, so one static page serves them all
export default function Page() {
  return <Suspense fallback={<Topbar title="Modellprüfung B1" />}><ExamPage /></Suspense>;
}
