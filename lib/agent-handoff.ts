import { completedGoal } from './workshop';
import { buildReminderSchedule, type ReminderPreferences } from './calendar';
import { planAsText } from './export';
import type { Intake, ResolutionPlan } from './types';

export function planAsAgentHandoff(
  plan: ResolutionPlan,
  intake: Intake,
  preferences: ReminderPreferences,
  now = new Date(),
) {
  const schedule = buildReminderSchedule(plan, intake, preferences, now);
  const finite = plan.yearPath === null;
  const finished = completedGoal(plan);
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const planText = planAsText(plan, intake);
  const longestFence = (planText.match(/~+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 2);
  const fence = '~'.repeat(longestFence + 1);

  if (finished) return [
    '# My Resolution Pal retrospective',
    'This goal is complete. Review what worked with me. Do not schedule new reminders.',
    fence, planText, fence,
  ].join('\n\n') + '\n';

  return [
    '# Help me follow through on my Resolution Pal plan',
    finite
      ? 'Use the plan below to help me start and finish this project. Follow the setup steps here when taking action.'
      : 'Use the plan below as context for a manageable check-in routine. Follow the setup steps here when taking action.',
    '## Set up only what I want',
    [
      '- Confirm the service, time zone, and proposed times with me before turning anything on.',
      '- Check whether I imported the Resolution Pal calendar or already have reminders. Avoid duplicates and use neutral event titles.',
      '- Skip dates that have already passed when setting up the schedule. Confirm a time with me for any kickoff or review reminders I want timed.',
      '- Use private reminders or scheduled chats where available. Keep my plan details in this handoff. If scheduling is unavailable, give me the schedule to add myself.',
      '- After setup, tell me what will happen, when it will start, and how I can pause or stop it.',
    ].join('\n'),
    '## Proposed schedule',
    [
      finite
        ? `- The plan starts on **${intake.startDate}**. Follow the kickoff below if one is listed.`
        : `- The plan starts on **${intake.startDate}**. Keep reminders within its first year, before **${schedule.endDate}**.`,
      `- The time zone at export was **${localZone}**. Confirm it with me.`,
      schedule.kickoff && `- On **${schedule.kickoff}**, prompt me to do the first task.`,
      ...(schedule.practice ?? []).map(({ date, time, minutes, count }) =>
        `- Reserve **${minutes} min** for practice starting **${date}** at **${time}** local time. ` +
        (count === 1 ? 'One session only.' : `Repeat weekly for **${count} sessions** including the first one.`),
      ),
      schedule.weekly
        ? `- Start **${schedule.weekly.date}** at **${preferences.time}** local time for **${schedule.weekly.count} weekly check-ins**, including the first one.`
        : plan.yearPath === undefined && preferences.includeWeekly !== false && '- There are no future weekly check-ins in this plan year. Ask me for a fresh start date if I want to set up a new schedule.',
      ...schedule.reviews.map(({ date, title }) => `- **${date}** · ${title}`),
      finite && !schedule.kickoff && '- Ask me whether a one-time check-in would help me finish.',
      plan.yearPath && schedule.reviews.length === 0 && '- No upcoming checkpoints are scheduled. Ask me what I would like to do next.',
    ].filter(Boolean).join('\n'),
    '## What to do at a check-in',
    [
      finite && '- Help me do my next task. If I got stuck, help me use the smaller version and ask whether I want one follow-up. Help me close the project when I meet the success measure.',
      schedule.practice && '- At practice time, prompt me to start. Let me decide afterwards whether to log anything.',
      (schedule.weekly || (plan.yearPath === undefined && preferences.includeWeekly !== false)) &&
        '- Each week, ask one short question about what I actually did. Use my plan’s progress measure and suggest the next action and its cue.',
      !finite && '- If I missed a week, offer my busy-week version and help me pick the next realistic cue. Skip catch-up tasks and streak resets.',
      plan.yearPath && '- On each checkpoint date, ask what happened and use that stage’s check. If I’m still working on it, suggest its next attempt. If the approach needs to change, suggest its adjustment. If it is complete, help me choose how to start the next stage.',
      plan.yearPath === undefined &&
        '- On review dates, help me look at the same measure. If the routine keeps slipping, suggest a smaller version or a better cue. If the goal is finished, ask if I want to close it out.',
    ].filter(Boolean).join('\n'),
    '## My plan',
    [fence, planText, fence].join('\n'),
  ].join('\n\n') + '\n';
}
