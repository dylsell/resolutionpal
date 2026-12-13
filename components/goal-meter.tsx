import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { addDays, formatDate } from '@/lib/dates';
import { goalProgress, type Goal, type Tally } from '@/lib/goal';

export default function GoalMeter({
  goal,
  values,
  start,
  index,
  busy,
  update,
}: {
  goal: Exclude<Goal, { kind: 'once' }>;
  values: Tally[];
  start: string;
  index: number;
  busy: boolean;
  update: (week: number, amount: number) => void;
}) {
  const habit = goal.kind === 'weeks';
  const latest = Math.min(habit ? 51 : 52, index);
  const [earlier, setEarlier] = useState<number>();
  const week = Math.min(earlier ?? latest, latest);
  const value = values.find((t) => t.week === week)?.amount ?? 0;
  const completed = goalProgress(goal, values);
  const unit = habit ? 'weeks' : goal.unit;
  const max = habit ? 7 : 1000000;
  const log = (amount: number) => update(week, amount);
  return (
    <div className="goal-meter">
      <strong>{habit ? 'Weeks at your pace' : 'Your year so far'}</strong>
      {habit && (
        <small>
          {goal.minutes} minutes on {goal.sessions} {goal.sessions === 1 ? 'day' : 'days'} earns a week
        </small>
      )}
      <div className="meter-total" aria-live="polite">
        <progress value={Math.min(completed, goal.count)} max={goal.count} aria-label="Year progress" />
        <b>
          {completed} / {goal.count} {unit}
        </b>
      </div>
      {index >= 0 && (
        <fieldset disabled={busy}>
          <legend className="sr-only">Record progress</legend>
          <select
            aria-label="Week to log"
            value={week}
            onChange={(e) => {
              const selected = Number(e.target.value);
              setEarlier(selected === latest ? undefined : selected);
            }}
          >
            {Array.from({ length: latest + 1 }, (_, i) => latest - i).map((w) => (
              <option key={w} value={w}>
                {index === w ? 'This week' : 'Week ' + (w + 1)} · {formatDate(addDays(start, w * 7), true)}
              </option>
            ))}
          </select>
          <div className="tally">
            <button type="button" disabled={!value} onClick={() => log(value - 1)} aria-label="Subtract one">
              <Minus size={16} />
            </button>
            {habit ? (
              <b>
                {value} / {goal.sessions} {goal.sessions === 1 ? 'day' : 'days'}
              </b>
            ) : (
              <input
                type="number"
                min="0"
                max={max}
                inputMode="numeric"
                aria-label={'Number of ' + unit + ' this week'}
                placeholder="0"
                value={value || ''}
                onChange={(e) => {
                  const amount = Number(e.target.value);
                  if (Number.isInteger(amount) && amount >= 0 && amount <= max) log(amount);
                }}
              />
            )}
            <button type="button" disabled={value >= max} onClick={() => log(value + 1)} className="log-unit">
              <Plus size={16} aria-hidden="true" /> {habit ? 'Log a day' : 'Add one'}
            </button>
          </div>
        </fieldset>
      )}
      <small role="status">
        {completed >= goal.count
          ? 'You reached your target! Look how far you’ve come.'
          : index < 0
            ? 'Start logging here on your first day.'
            : habit && value >= goal.sessions
              ? 'Week earned! Your earlier weeks are yours to keep.'
              : habit
                ? value
                  ? goal.sessions - value === 1
                    ? 'One more day earns this week.'
                    : goal.sessions - value + ' more days earn this week.'
                  : 'Log each day you reached your minutes. Earlier weeks are yours to keep.'
                : 'Log only what you completed in the selected week.'}
      </small>
    </div>
  );
}
