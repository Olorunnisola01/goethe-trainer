import type { Metadata } from 'next';
import { Topbar } from '@/components/layout/Topbar';
import { PlanPage } from '@/components/plan/PlanPage';

export const metadata: Metadata = {
  title: 'Study plan',
  description: 'Your personal German study plan from A1 to B2: choose your level, chapters, skills and study days, and get real lessons for every day.',
};

export default function StudyPlanPage() {
  return (
    <>
      <Topbar title="Study plan" english />
      <PlanPage />
    </>
  );
}
