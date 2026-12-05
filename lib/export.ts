import type { Intake, ResolutionPlan } from './types';
import { addDays, formatDate } from './dates';

export function planAsText(plan: ResolutionPlan, intake: Intake): string {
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
    ...(plan.chosenResource ? [`MY FIRST STEP RESOURCE\n${plan.chosenResource.title}\n${plan.chosenResource.sourceUrl}`] : []),
    ...(!plan.chosenResource && plan.resourceBrief ? [
      `RESOURCE TO FIND\n${plan.resourceBrief.title}\n${plan.resourceBrief.purpose}\nSearch: ${plan.resourceBrief.query}`,
    ] : []),
    `MY FIRST WEEK\n${firstWeek}`,
    `WHY IT MATTERS\n${plan.why}`, `WHAT SUCCESS LOOKS LIKE\n${plan.successMeasure}`,
    `MY WEEKLY RHYTHM\n${plan.weeklyRoutine.map(a => `${a.action}\n${a.frequency} · ${a.minutesPerWeek} min/week`).join('\n\n')}`,
    ...(!session && plan.practiceGuide?.length ? [
      `MAKE IT YOURS\n${plan.practiceGuide.map(({ title, detail }) => title + '\n' + detail).join('\n\n')}`,
    ] : []),
    `MY BUSY-WEEK VERSION\n${plan.minimumVersion}`, `HOW TO GET BACK ON TRACK\n${plan.obstaclePlan}`,
    `MY FIRST 90 DAYS\n${plan.milestones.map(a => `Day ${a.day} · ${formatDate(addDays(intake.startDate, a.day))}\n${a.title}\n${a.detail}`).join('\n\n')}`,
    ...(plan.maintenance ? [
      `AFTER DAY 90\nWhen to check in\n${plan.maintenance.checkIn}\n\nWhat to do next\n${plan.maintenance.adjust}`,
    ] : []),
    `A QUESTION TO COME BACK TO\n${plan.reflection}`, plan.encouragement, 'Made with Resolution Pal · https://resolutionpal.com',
  ].join('\n\n');
}
