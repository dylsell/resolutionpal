import type { ResolutionPlan } from './types';

export type Clock = {
  elapsedMs: number;
  runningSince: number | null;
};

// Use wall time so returning to a sleeping tab catches up in one tick.
// Changing the size of the session pauses it without discarding time spent.
export function advanceClock(
  clock: Clock,
  now: number,
  durationMs: number,
  action: 'tick' | 'toggle' | 'pause',
): Clock {
  const { runningSince, elapsedMs } = clock;
  if (runningSince === null) {
    if (action !== 'toggle') return clock;
    return { elapsedMs: elapsedMs >= durationMs ? 0 : elapsedMs, runningSince: now };
  }
  const next = Math.min(durationMs, elapsedMs + Math.max(0, now - runningSince));
  return {
    elapsedMs: next,
    runningSince: action === 'tick' && next < durationMs ? Math.max(now, runningSince) : null,
  };
}

export function clockText(remainingMs: number) {
  const seconds = Math.ceil(Math.max(0, remainingMs) / 1000);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600));
  return parts.map((n) => String(n).padStart(2, '0')).join(':');
}

type SessionPlan = Pick<ResolutionPlan, 'firstWeek' | 'goal' | 'firstSession' | 'weeklyRoutine'>;

export function sessionInfo(plan: SessionPlan, index: number) {
  const action = plan.firstWeek[index];
  const practiceIndex = plan.firstWeek.findIndex((step) => step.kind === 'practice');
  const guide = action && practiceIndex === index ? plan.firstSession : undefined;
  const target = plan.goal?.kind === 'weeks' ? plan.goal.minutes : undefined;
  // Generated plans can carry per-session durations. Older plans may only
  // have a weekly total, which should never become a single sitting.
  const routine = plan.weeklyRoutine[0];
  const perSession =
    routine && 'minutesPerSession' in routine && typeof routine.minutesPerSession === 'number'
      ? routine.minutesPerSession
      : undefined;
  const minutes = action?.minutes ?? target ?? perSession ?? plan.firstWeek[practiceIndex]?.minutes ?? 10;
  return {
    action,
    guide,
    minutes: minutes > 0 && minutes <= 10080 ? minutes : 10,
    dayMinutes: !action || action.kind === 'practice' ? target : undefined,
  };
}
