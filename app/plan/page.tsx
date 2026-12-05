import type { Metadata } from 'next';
import '../resource-finder.css';
import { hostedSupportUrl } from '@/lib/support';
import PlanResult from '@/components/plan-result';
export const metadata: Metadata = { title: 'Your next chapter', robots: { index: false, follow: true } };
export default function PlanPage() { return <PlanResult supportUrl={hostedSupportUrl(process.env.RESOLUTION_PAL_SUPPORT_URL)} />; }
