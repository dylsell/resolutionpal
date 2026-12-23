import { Target } from 'lucide-react';
import { goalLabel, cadence, type Vision, type Goal } from '@/lib/goal';

export function GoalCard({
  goal,
  vision,
  children,
  compact,
}: {
  goal: Goal;
  vision?: Vision;
  compact?: boolean;
  children?: React.ReactNode;
}) {
  const spare = goal.kind === 'weeks' ? 52 - goal.count : 0;
  return (
    <div className="goal-card">
      <Target size={22} aria-hidden="true" />
      <div>
        <span>{goal.kind === 'once' ? 'Your finish' : (vision?.title ?? 'Your 12-month target')}</span>
        <strong>{goalLabel(goal)}</strong>
        {!compact && cadence(goal) && <small>{cadence(goal)}</small>}
        {!compact && spare > 0 && (
          <small>
            {spare} {spare === 1 ? 'week' : 'weeks'} to spare. Every good week counts, even after a break.
          </small>
        )}
        {children}
      </div>
    </div>
  );
}
