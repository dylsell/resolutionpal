// The same choice travels from the interview to the pitch and the year tracker.
export type Goal =
  | { kind: 'weeks'; activity: string; minutes: number; sessions: number; count: number }
  | { kind: 'total'; unit: string; count: number }
  | { kind: 'once'; finish: string };

export function goalLabel(goal: Goal) {
  if (goal.kind === 'once') return 'Just this finish · ' + goal.finish;
  if (goal.kind === 'total') return goal.count + ' ' + goal.unit + ' in 12 months';
  const days = goal.sessions === 1 ? 'day' : 'days';
  return `${goal.activity} · ${goal.minutes} min, ${goal.sessions} ${days}/week for ${goal.count} weeks`;
}

const short = (v: string) => typeof v === 'string' && !!v.trim() && v.length <= 46;
const within = (n: number, max: number) => Number.isInteger(n) && n > 0 && n <= max;
export function validGoal(goal: Goal, budget: number) {
  if (!goal) return false;
  if (goal.kind === 'once') return short(goal.finish);
  if (goal.kind === 'total') return short(goal.unit) && within(goal.count, 1000000);
  return (
    goal.kind === 'weeks' &&
    short(goal.activity) &&
    within(goal.count, 52) &&
    within(goal.sessions, 7) &&
    within(goal.minutes, budget) &&
    goal.sessions * goal.minutes <= budget
  );
}

// An ambition change must also change the number shown in check-ins. Keep the
// session itself stable where possible, especially for someone with little time.
export function adjustGoal(goal: Goal, direction: string | undefined, budget: number): Goal {
  if (goal.kind === 'once' || (direction !== 'bigger' && direction !== 'easier')) return goal;
  const sign = direction === 'bigger' ? 1 : -1;
  const step = Math.max(1, Math.round(goal.count / 6));
  if (goal.kind === 'total')
    return { ...goal, count: Math.min(1000000, Math.max(1, goal.count + sign * step)) };
  const count = Math.min(52, Math.max(1, goal.count + sign * step));
  if (count !== goal.count) return { ...goal, count };
  const minutes = Math.max(1, Math.min(Math.floor(budget / goal.sessions), goal.minutes + sign));
  return { ...goal, minutes };
}

export type Tally = { week: number; amount: number };
export function validTallies(values: Tally[]) {
  return (
    Array.isArray(values) &&
    values.length <= 53 &&
    new Set(values.map((v) => v?.week)).size === values.length &&
    values.every(
      (v) => v && Number.isInteger(v.week) && v.week >= 0 && v.week <= 52 && within(v.amount, 1000000),
    )
  );
}
export function setTally(values: Tally[], week: number, amount: number) {
  const next = values.filter((v) => v.week !== week);
  if (amount !== 0) next.push({ week, amount });
  return validTallies(next) ? next.sort((a, b) => a.week - b.week) : values;
}
export function goalProgress(goal: Exclude<Goal, { kind: 'once' }>, values: Tally[]) {
  if (goal.kind === 'weeks') return values.filter((v) => v.week < 52 && v.amount >= goal.sessions).length;
  return values.reduce((n, v) => n + v.amount, 0);
}

// Suggestions are cumulative, so a break never wipes out earlier progress.
export function checkpointGoal(goal: Goal, month: number) {
  if (goal.kind === 'once') return '';
  const amount = Math.floor((goal.count * month) / 12);
  if (!amount) return '';
  return amount + ' / ' + goal.count + ' ' + (goal.kind === 'weeks' ? 'weeks at your pace' : goal.unit);
}
