import { Target } from 'lucide-react';
import { goalLabel, type Goal } from '@/lib/goal';

export function GoalCard({
  goal,
  children,
  compact,
}: {
  goal: Goal;
  compact?: boolean;
  children?: React.ReactNode;
}) {
  const spare = goal.kind === 'weeks' ? 52 - goal.count : 0;
  return (
    <div className="goal-card">
      <Target size={22} aria-hidden="true" />
      <div>
        <span>{goal.kind === 'once' ? 'Your finish' : 'Your 12-month target'}</span>
        <strong>{goalLabel(goal)}</strong>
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
