import type { Intake, ResolutionPlan } from './types';
import { goalLabel, goalProgress, checkpointGoal } from './goal';
import { addDays, formatDate } from './dates';
import { yearCheckpointDate } from './calendar';

export function planAsText(plan: ResolutionPlan, intake: Intake): string {
  const finite = plan.yearPath === null;
  const practiceIndex = plan.firstWeek.findIndex(action => action.kind === 'practice');
  const session = practiceIndex >= 0 ? plan.firstSession : undefined;
  const firstWeek = plan.firstWeek.map((action, index) => {
    const summary = `${index + 1}. ${action.title} (${action.minutes} min)\n${action.detail}`;
    if (!session || index !== practiceIndex) return summary;
    return [
      summary,
      'HOW TO DO THIS SESSION',
      ...session.steps.map((step, index) => `   ${index + 1}. ${step}`),
      'DONE WHEN',
      session.doneWhen,
      'IF YOU GET STUCK',
      session.adjustIf.signal + ' ' + session.adjustIf.change,
    ].join('\n');
  }).join('\n\n');
  return [
    `${plan.title}\nA Resolution Pal plan`,
    `Starting ${formatDate(intake.startDate)} · ${intake.minutesPerWeek} minutes a week`,
    `MY RESOLUTION\n${plan.resolution}`,
    ...(plan.goal && plan.goal.kind !== 'once' ? [
      'MY ANNUAL TARGET\n' + goalLabel(plan.goal) + '\n' +
      goalProgress(plan.goal, plan.companion?.tallies ?? []) + ' / ' + plan.goal.count + ' ' +
      (plan.goal.kind === 'weeks' ? 'weeks at my target' : plan.goal.unit) + ' logged',
      ...(plan.companion?.tallies?.length ? ['MY WEEKLY TOTALS\n' + plan.companion.tallies.map(t =>
        addDays(intake.startDate, t.week * 7) + ' · ' + t.amount + ' ' +
        (plan.goal?.kind === 'weeks' ? 'days' + (t.sessions ? ' (target ' + t.sessions + ' × ' + t.minutes + ' min)' : '') : plan.goal?.kind === 'total' ? plan.goal.unit : '')).join('\n')] : []),
    ] : []),
    ...(plan.chosenResource ? [`MY FIRST STEP RESOURCE\n${plan.chosenResource.title}\n${plan.chosenResource.sourceUrl}`] : []),
    ...(!plan.chosenResource && plan.resourceBrief ? [
      `RESOURCE TO FIND\n${plan.resourceBrief.title}\n${plan.resourceBrief.purpose}\nSearch: ${plan.resourceBrief.query}`,
    ] : []),
    ...(plan.companion?.weeks?.length ? ['MY CHECK-INS\n' + plan.companion.weeks.map(w=>
      w.day+' · '+({full:'Tried it',little:'Tried a smaller step',stuck:'Got stuck',change:'Change approach'})[w.outcome]+(w.suggestion?' · '+w.suggestion:'')).join('\n')] : []),
    ...(plan.companion?.finished ? ['Project finished'] : []),
    `MY FIRST WEEK\n${firstWeek}`,
    `WHY IT MATTERS\n${plan.why}`, `WHAT SUCCESS LOOKS LIKE\n${plan.successMeasure}`,
    `${finite ? 'HOW TO FINISH' : 'MY WEEKLY RHYTHM'}\n${plan.weeklyRoutine.map(a => `${a.action}\n${a.frequency} · ${a.minutesPerWeek} ${finite ? 'min' : 'min/week'}`).join('\n\n')}`,
    ...(!session && plan.practiceGuide?.length ? [
      `MAKE IT YOURS\n${plan.practiceGuide.map(({ title, detail }) => title + '\n' + detail).join('\n\n')}`,
    ] : []),
    `${finite ? 'MY SMALLER VERSION' : 'MY BUSY-WEEK VERSION'}\n${plan.minimumVersion}`, `HOW TO GET BACK ON TRACK\n${plan.obstaclePlan}`,
    ...(plan.yearPath ? [
      `MY PLAN YEAR\n${plan.yearPath.stages.map((stage, index, stages) => {
        const first = index === 0 ? 1 : stages[index - 1].throughMonth + 1;
        const months = first === stage.throughMonth ? `Month ${first}` : `Months ${first}–${stage.throughMonth}`;
        const checkpoint = formatDate(yearCheckpointDate(intake.startDate, stage.throughMonth));
        const outcome = plan.yearProgress?.checkIns.find(entry => entry.throughMonth === stage.throughMonth)?.outcome;
        return [
          months, stage.title, stage.detail, plan.goal && checkpointGoal(plan.goal, stage.throughMonth), `Check in on ${checkpoint}`, stage.check,
          stage.nextAttempt && `Keep going: ${stage.nextAttempt}`,
          stage.adjustment && `Try a change: ${stage.adjustment}`,
          outcome === 'met' && 'Marked complete',
          outcome === 'retry' && 'My check-in: Keep going',
          outcome === 'change' && 'My check-in: Try a change',
        ].filter(Boolean).join('\n');
      }).join('\n\n')}`,
    ] : []),
    ...(plan.yearPath === undefined ? [
      `MY FIRST 90 DAYS\n${plan.milestones.map(a => `Day ${a.day} · ${formatDate(addDays(intake.startDate, a.day))}\n${a.title}\n${a.detail}`).join('\n\n')}`,
      ...(plan.maintenance ? [
        `AFTER DAY 90\nWhen to check in\n${plan.maintenance.checkIn}\n\nWhat to do next\n${plan.maintenance.adjust}`,
      ] : []),
    ] : []),
    `A QUESTION TO COME BACK TO\n${plan.reflection}`, plan.encouragement, 'Made with Resolution Pal · https://resolutionpal.com',
  ].join('\n\n');
}
