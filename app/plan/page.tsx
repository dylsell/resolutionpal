import type { Metadata } from 'next';
import '../resource-finder.css';
import '../plan-result.css';
import PlanResult from '@/components/plan-result';
export const metadata: Metadata = { title: 'Your next chapter', robots: { index: false, follow: true } };
export default function PlanPage() { return <PlanResult />; }
