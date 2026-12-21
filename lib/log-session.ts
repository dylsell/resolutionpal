import { yearCheckpointDate } from './calendar';
import { addDays } from './dates';
import { setFirstWeekProgress } from './first-week';
import type { FunnelEvent, Intake, ResolutionPlan } from './types';
import { logUnits, recordWeek, weekOf } from './workshop';

export type SessionKind = 'step' | 'weekly' | 'tiny';

function daysLogged(plan: ResolutionPlan, week: number) {
  return plan.companion?.tallies?.find((entry) => entry.week === week)?.amount ?? 0;
}

export function canCreditDay(plan: ResolutionPlan, intake: Intake, today: string) {
  const week = weekOf(intake.startDate, today);
  if (plan.goal?.kind !== 'weeks' || week < 0 || week >= 52 || plan.lastSessionDay === today) return false;
  // The meter stores week totals. If it was already used today, let the
  // visitor correct that total there rather than risk counting today twice.
  if (plan.companion?.weeks?.some((w) => w.viaMeter && w.day === today)) return false;
  return addDays(intake.startDate, week * 7 + daysLogged(plan, week)) <= today;
}

export function logSession(
  plan: ResolutionPlan,
  intake: Intake,
  kind: SessionKind,
  index: number,
  creditDay: boolean,
  today: string,
): { plan: ResolutionPlan; events: FunnelEvent[] } {
  const { startDate } = intake;
  const events: FunnelEvent[] = [];
  if (kind === 'step' && !plan.firstWeek[index]) return { plan, events };
  const next = { ...plan };
  const first = plan.firstWeekProgress;
  const tiny = kind === 'tiny';

  // A completion is one-way. The editable checklist also supports undo.
  if ((kind === 'step' && !first?.completed.includes(index)) || (tiny && !first?.smallerTried)) {
    const result = setFirstWeekProgress(
      plan,
      intake,
      tiny ? { type: 'smaller' } : { type: 'step', index },
      today,
    );
    next.firstWeekProgress = result.progress;
    events.push(...result.events);
  } else if (kind === 'weekly' && !first?.firstPracticeOn) {
    next.firstWeekProgress = { completed: [], ...first, firstPracticeOn: today };
    events.push('first_practice_attempted');
    if (today >= startDate && today < addDays(startDate, 7)) events.push('first_practice_week_one');
  }

  const practice = kind !== 'step' || plan.firstWeek[index]?.kind === 'practice';
  if (!practice || today < startDate || today > yearCheckpointDate(startDate, 12)) {
    return { plan: next, events };
  }

  const week = weekOf(startDate, today);
  const weeks = plan.companion?.weeks ?? [];
  const current = weeks.find((w) => weekOf(startDate, w.day) === week);
  const credit = !tiny && creditDay && canCreditDay(plan, intake, today);
  if (credit) {
    next.companion = logUnits(plan, startDate, week, daysLogged(plan, week) + 1, today);
    next.lastSessionDay = today;
  }

  // A session is an explicit report even if the user later corrects a tally.
  // A shorter visit should never erase a full attempt from the same week.
  if (credit || current?.outcome !== 'full') {
    next.companion = recordWeek(next, startDate, tiny ? 'little' : 'full', today);
  }
  if (!current) events.push('week_checked');
  if (current?.outcome !== 'full' && current?.outcome !== 'little') {
    events.push(tiny ? 'week_little' : 'week_attempt');
    const last = weeks.at(-1);
    if (last && week - weekOf(startDate, last.day) > 1) events.push('week_return');
  }
  return { plan: next, events };
}
