import { addDays, localDate } from './dates';
import type { FirstWeekProgress, FunnelEvent, Intake, ResolutionPlan } from './types';

type ProgressChange = { type: 'step'; index: number } | { type: 'smaller' };

export function setFirstWeekProgress(
  plan: ResolutionPlan,
  intake: Intake,
  change: ProgressChange,
  today = localDate(),
): { progress: FirstWeekProgress; events: FunnelEvent[] } {
  const current = plan.firstWeekProgress ?? { completed: [] };
  const events: FunnelEvent[] = [];
  if (change.type === 'smaller') {
    const smallerTried = !current.smallerTried;
    const progress = { ...current, smallerTried };
    if (smallerTried && !current.smallerTriedOn) {
      progress.smallerTriedOn = today;
      events.push('smaller_attempted');
    }
    return { progress, events };
  }

  const step = plan.firstWeek[change.index];
  if (!step) return { progress: current, events };
  if (current.completed.includes(change.index)) {
    return { progress: { ...current, completed: current.completed.filter(index => index !== change.index) }, events };
  }

  const progress = { ...current, completed: [...current.completed, change.index].sort((a, b) => a - b) };
  if (!current.firstStepOn) {
    progress.firstStepOn = today;
    events.push('first_step_done');
  }
  if (step.kind === 'practice' && !current.firstPracticeOn) {
    progress.firstPracticeOn = today;
    events.push('first_practice_attempted');
    if (today >= intake.startDate && today < addDays(intake.startDate, 7)) events.push('first_practice_week_one');
  }
  return { progress, events };
}
