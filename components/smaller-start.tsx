import type { ResolutionPlan } from '@/lib/types';

export default function SmallerStart({ plan, onToggle }: { plan: ResolutionPlan; onToggle: () => void }) {
  const tried = Boolean(plan.firstWeekProgress?.smallerTried);
  return (
    <details className="smaller-start no-print" open={tried || undefined}>
      <summary>{tried ? 'Smaller version tried' : 'Need a smaller start?'}</summary>
      <p>{plan.minimumVersion}</p>
      <p>{plan.obstaclePlan}</p>
      <button className="button button-outline" type="button" onClick={onToggle}>
        {tried ? 'Undo smaller attempt' : 'I tried the smaller version'}
      </button>
    </details>
  );
}
