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
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const planText = planAsText(plan, intake);
  const longestFence = (planText.match(/~+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 2);
  const fence = '~'.repeat(longestFence + 1);

  return [
    '# Help me follow through on my Resolution Pal plan',
    'Use the plan below as context for a manageable check-in routine. Follow the setup steps here when taking action.',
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
      `- The plan starts on **${intake.startDate}**. Keep reminders within its first year, before **${schedule.endDate}**.`,
      `- The time zone at export was **${localZone}**. Confirm it with me.`,
      schedule.kickoff && `- On **${schedule.kickoff}**, prompt me to do the first task.`,
      schedule.weekly
        ? `- Start **${schedule.weekly.date}** at **${preferences.time}** local time for **${schedule.weekly.count} weekly check-ins**, including the first one.`
        : '- There are no future weekly check-ins in this plan year. Ask me for a fresh start date if I want to set up a new schedule.',
      ...schedule.reviews.map(({ date, title }) => `- **${date}** · ${title}`),
    ].filter(Boolean).join('\n'),
    '## What to do at a check-in',
    [
      '- Each week, ask one short question about what I actually did. Use my plan’s progress measure and suggest the next action and its cue.',
      '- If I missed a week, offer my busy-week version and help me pick the next realistic cue. Skip catch-up tasks and streak resets.',
      '- On review dates, help me look at the same measure. If the routine keeps slipping, suggest a smaller version or a better cue. If the goal is finished, ask if I want to close it out.',
    ].join('\n'),
    '## My plan',
    [fence, planText, fence].join('\n'),
  ].join('\n\n') + '\n';
}
