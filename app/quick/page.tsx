import type { Metadata } from 'next';
import Quick from '@/components/quick';

export const metadata: Metadata = { title: 'Build my plan', robots: { index: false, follow: true } };
export default function QuickPage() {
  return <Quick />;
}
