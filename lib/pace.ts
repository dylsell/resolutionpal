import { yearCheckpointDate } from './calendar';
import { addDays, formatDate } from './dates';
import { ACTIVE_WEEKS, goalProgress, type Goal, type Tally } from './goal';
import { weekOf } from './workshop';

type CountedGoal = Exclude<Goal, { kind: 'once' }>;
type Guidance = { title: string; detail: string; celebrating?: true };

function weeks(n: number) {
  return n === 1 ? '1 week' : n + ' weeks';
}

function habitPace(
  goal: Extract<Goal, { kind: 'weeks' }>,
  earned: number,
  days: number,
  index: number,
  daysLeft: number,
  nextWeek: string,
): Guidance {
  const needed = goal.sessions - days;
  const done = needed <= 0;
  const possible = 51 - index + Number(!done && daysLeft >= needed);
  const spare = earned + possible - goal.count;
  let title = `${goal.minutes} min on ${needed}${days ? ' more' : ''} ${needed === 1 ? 'day' : 'days'} this week`;
  if (done) title = 'Week earned!';
  else if (daysLeft < needed) {
    // Never suggest squeezing multiple practice days into a single day.
    title = index === 51 ? 'Every day you try counts' : 'A fresh week starts ' + formatDate(nextWeek, true);
  }
  let detail: string;
  if (possible === 0) detail = 'Your practice days are saved, including partial weeks.';
  else if (spare > 0) detail = 'You have room for ' + weeks(spare) + ' off.';
  else if (spare === 0) detail = 'You can reach your goal with ' + weeks(possible) + ' at this pace.';
  else detail = 'At your usual pace you can reach ' + weeks(earned + possible) + ' this year.';
  return { title, detail, ...(done && { celebrating: true }) };
}

function totalPace(
  goal: Extract<Goal, { kind: 'total' }>,
  remaining: number,
  logged: number,
  weeksLeft: number,
  budget: number,
): Guidance {
  // Keep the plan's original pace while it fits, using the spare weeks first.
  // Anchor this week's target before its own logs so entering progress doesn't move the finish line.
  const starting = remaining + logged;
  const original = goal.count / ACTIVE_WEEKS;
  const required = starting / weeksLeft;
  const cost = goal.minutesPerUnit;
  const capacity = cost ? budget / cost : Infinity;
  const rate = Math.min(starting, Math.max(required, original), capacity);
  const done = logged >= rate;
  let title: string;
  if (done) title = 'You met this week’s pace!';
  else if (cost) {
    const minutes = Math.ceil(Math.min(budget, (rate - logged) * cost));
    title = `Try ${minutes}${logged ? ' more' : ''} min this week`;
  } else if (rate >= 1) title = `Aim for ${Math.ceil(rate - logged)}${logged ? ' more' : ''} this week`;
  else title = 'Work on the next one this week';

  // After reaching this week's pace, recalculate the forecast from *all* logs,
  // including any extra finishes. Never suggest going over the chosen budget.
  const available = weeksLeft - Number(done);
  const work = done ? remaining : starting;
  const spare = available - Math.ceil((work * ACTIVE_WEEKS) / goal.count);
  const room = cost ? Math.floor((budget * available) / cost) : Infinity;
  if (room < work) {
    const fits = Math.max(0, room - (done ? 0 : logged));
    return {
      title,
      detail: fits
        ? `At ${budget} min a week, about ${fits} more could fit this year.`
        : 'Keep your usual time. Log anything you finish.',
      ...(done && { celebrating: true }),
    };
  }
  const forecast = Math.min(work, Math.max(original, work / available));
  const cadence =
    forecast < 0.67
      ? 'About one every ' + weeks(Math.round(1 / forecast))
      : 'About ' + Math.round(forecast * 10) / 10 + ' a week';
  const detail = [`${remaining} to go`, cadence, spare > 0 ? weeks(spare) + ' to spare' : '']
    .filter(Boolean)
    .join(' · ');
  return { title, detail, ...(done && { celebrating: true }) };
}

export function paceFor(
  goal: CountedGoal,
  values: Tally[],
  start: string,
  today: string,
  minutesPerWeek: number,
): Guidance {
  const index = weekOf(start, today);
  const completed = goalProgress(goal, values);
  const remaining = goal.count - completed;
  if (remaining <= 0) {
    return {
      title: 'You reached your target!',
      detail:
        remaining < 0
          ? `You’re ${-remaining} beyond your goal. Every extra effort counts.`
          : 'Take a moment to celebrate. You can keep logging here.',
      celebrating: true,
    };
  }
  if (index < 0) {
    return {
      title: 'Your year starts ' + formatDate(start, true),
      detail: 'Log your progress here from your first day.',
    };
  }
  // Totals can include the one or two days after the 52 full weeks.
  const last = yearCheckpointDate(start, 12);
  if (index >= 52) {
    if (goal.kind === 'total' && today <= last) {
      return {
        title: 'The final stretch',
        detail: 'Log any finishes through ' + formatDate(last, true) + '.',
      };
    }
    return { title: 'Your year in numbers', detail: 'Pick a week below to update your record.' };
  }
  const logged = values.find((v) => v.week === index)?.amount ?? 0;
  if (goal.kind === 'total') return totalPace(goal, remaining, logged, 52 - index, minutesPerWeek);
  const nextWeek = addDays(start, (index + 1) * 7);
  // Date-only ISO strings parse as UTC midnight, even across daylight-saving changes.
  const daysLeft = (Date.parse(nextWeek) - Date.parse(today)) / 86_400_000;
  const entry = values.find((v) => v.week === index);
  const current = entry?.sessions ? { ...goal, sessions: entry.sessions, minutes: entry.minutes! } : goal;
  return habitPace(current, completed, logged, index, daysLeft, nextWeek);
}
