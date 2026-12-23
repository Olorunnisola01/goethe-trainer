import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Topbar } from '@/components/layout/Topbar';
import { PathRoadmap } from '@/components/path/PathRoadmap';
import { PATH_LEVELS, getPath } from '@/lib/path';

export const dynamicParams = false;
export const generateStaticParams = () => PATH_LEVELS.map(level => ({ level }));

type Props = { params: Promise<{ level: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { level } = await params;
  return { title: `Lernpfad ${level}`, description: `Schritt für Schritt durch ${level}: Wörter, Grammatik, Quiz, Dialoge und Wiederholung in der richtigen Reihenfolge.` };
}

export default async function PathPage({ params }: Props) {
  const { level } = await params;
  if (!getPath(level)) notFound();
  return (
    <>
      <Topbar title={`Lernpfad ${level}`} />
      <PathRoadmap level={level} />
    </>
  );
}
