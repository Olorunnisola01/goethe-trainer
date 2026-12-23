import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LessonPlayer } from '@/components/path/LessonPlayer';

export const metadata: Metadata = {
  title: 'Lektion',
  description: 'Eine Lektion des Lernpfads: Wörter, Grammatik, Quiz und Wiederholung.',
};

// Which lesson is in the address (?id=a1-01-w1), so one static page serves them all
export default function LessonPage() {
  return <Suspense fallback={<div className="lp-player" />}><LessonPlayer /></Suspense>;
}
