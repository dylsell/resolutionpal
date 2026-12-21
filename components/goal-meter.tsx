import { useId, useMemo, useState } from 'react';
import { Check, CircleCheck, Minus, Plus, Target, Trophy } from 'lucide-react';
import { addDays, formatDate } from '@/lib/dates';
import { goalProgress, type Goal, type Tally } from '@/lib/goal';
import { paceFor } from '@/lib/pace';
import s from './pace.module.css';

type CountedGoal = Exclude<Goal, { kind: 'once' }>;

function WeekMap({
  goal,
  dates,
  values,
  week,
  select,
  latest,
  busy,
}: {
  goal: CountedGoal;
  dates: string[];
  values: Tally[];
  week: number;
  select: (week: number) => void;
  latest: number;
  busy: boolean;
}) {
  const group = useId();
  const amounts = new Map(values.map((v) => [v.week, v]));
  return (
    <div className={s.map} role="radiogroup" aria-label="Choose a week to update">
      {Array.from({ length: 52 }, (_, i) => {
        const entry = amounts.get(i);
        const amount = entry?.amount ?? 0;
        const target = entry?.sessions ?? (goal.kind === 'weeks' ? goal.sessions : 0);
        const partial = goal.kind === 'weeks' && amount > 0 && amount < target;
        const future = i > latest;
        const state = partial ? s.partial : amount ? s.logged : future ? s.future : s.empty;
        const result =
          goal.kind === 'weeks'
            ? amount + ' of ' + target + (target === 1 ? ' day' : ' days')
            : amount + ' ' + goal.unit;
        const label = `Week ${i + 1} · ${dates[i]} · ${future ? 'Upcoming' : result}`;
        return (
          <label key={i} className={s.cell} title={label}>
            <input
              type="radio"
              name={group}
              checked={week === i}
              disabled={future || busy}
              aria-label={label}
              onChange={() => select(i)}
            />
            <span className={state}>
              {amount > 0 && !partial && <Check size={13} strokeWidth={3.5} aria-hidden />}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export default function GoalMeter({
  goal,
  values,
  start,
  index,
  busy,
  update,
  today,
  minutesPerWeek,
}: {
  goal: CountedGoal;
  values: Tally[];
  start: string;
  index: number;
  busy: boolean;
  update: (week: number, amount: number) => void;
  today: string;
  minutesPerWeek: number;
}) {
  const habit = goal.kind === 'weeks';
  const latest = Math.min(habit ? 51 : 52, index);
  const dates = useMemo(
    () => Array.from({ length: 53 }, (_, i) => formatDate(addDays(start, i * 7), true)),
    [start],
  );
  const [earlier, setEarlier] = useState<number>();
  const week = Math.min(earlier ?? latest, latest);
  const select = (w: number) => setEarlier(w === latest ? undefined : w);
  const entry = values.find((t) => t.week === week);
  const value = entry?.amount ?? 0;
  const target = entry?.sessions ?? (habit ? goal.sessions : 0);
  const completed = goalProgress(goal, values);
  const unit = habit ? 'weeks' : goal.unit;
  const max = habit ? 7 : 1000000;
  const log = (amount: number) => update(week, amount);
  const pace = paceFor(goal, values, start, today, minutesPerWeek);
  const Icon = completed >= goal.count ? Trophy : pace.celebrating ? CircleCheck : Target;
  return (
    <div className={'goal-meter ' + s.meter}>
      <div className={s.coach} role="status">
        <span className={pace.celebrating ? s.win : s.aim}>
          <Icon size={23} aria-hidden />
        </span>
        <div>
          <strong>{pace.title}</strong>
          <small>{pace.detail}</small>
        </div>
      </div>
      {index >= 0 && (
        <fieldset className={s.controls} disabled={busy}>
          <legend className="sr-only">Record progress</legend>
          {week !== latest && (
            <div className={s.editing}>
              <span>Editing week {week + 1}</span>
              <button type="button" onClick={() => select(latest)}>
                Back to {latest === index ? 'this week' : 'last entry'}
              </button>
            </div>
          )}
          {entry?.sessions && (
            <small>
              Original pace · {entry.minutes} minutes on {entry.sessions}{' '}
              {entry.sessions === 1 ? 'day' : 'days'}
            </small>
          )}
          <select aria-label="Week to log" value={week} onChange={(e) => select(Number(e.target.value))}>
            {Array.from({ length: latest + 1 }, (_, i) => latest - i).map((w) => (
              <option key={w} value={w}>
                {w === 52 ? 'Final days' : index === w ? 'This week' : 'Week ' + (w + 1)}
                {' · '}
                {dates[w]}
              </option>
            ))}
          </select>
          <div className={s.tally}>
            <button type="button" disabled={!value} onClick={() => log(value - 1)} aria-label="Subtract one">
              <Minus size={18} />
            </button>
            {habit ? (
              <b aria-live="polite">
                {value} / {target} {target === 1 ? 'day' : 'days'}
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
            <button type="button" disabled={value >= max} onClick={() => log(value + 1)} className={s.add}>
              <Plus size={17} strokeWidth={2.7} aria-hidden /> {habit ? 'Log a day' : 'Add one'}
            </button>
          </div>
        </fieldset>
      )}
      <div className={'meter-total ' + s.year} aria-live="polite">
        <b>
          {completed} / {goal.count} {unit}
        </b>
        <progress value={Math.min(completed, goal.count)} max={goal.count} aria-label="Year progress" />
      </div>
      <WeekMap
        goal={goal}
        dates={dates}
        values={values}
        week={week}
        select={select}
        latest={latest}
        busy={busy}
      />
      <div className={s.key}>
        <span>
          <i className={s.logged} />
          {habit ? 'Earned' : 'Logged'}
        </span>
        {habit && (
          <span>
            <i className={s.partial} />
            Partial
          </span>
        )}
        {latest >= 0 && week < 52 && (
          <span>
            <i className={s.selected} />
            {week === index ? 'This week' : 'Selected'}
          </span>
        )}
      </div>
    </div>
  );
}
