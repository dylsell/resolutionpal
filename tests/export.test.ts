import { describe, expect, it } from 'vitest';
import { planAsText } from '../lib/export';
import type { Intake, ResolutionPlan } from '../lib/types';

const intake: Intake = {
  goal: 'Sketch in the kitchen',
  motivation: 'Make a little room for drawing again',
  success: 'Fill three sketchbook pages',
  baseline: 'I have a sketchbook but rarely open it',
  obstacle: 'Late evenings',
  minutesPerWeek: 15,
  startDate: '2027-01-01',
};

const savedPlan: ResolutionPlan = {
  title: 'Sketch after breakfast',
  resolution: 'On Saturdays after breakfast, sketch one kitchen object.',
  why: 'Make room for drawing again.',
  successMeasure: 'Fill three pages in my sketchbook.',
  firstWeek: [
    { title: 'Set out the sketchbook', detail: 'Leave it by the breakfast table.', minutes: 2 },
    { title: 'Sketch the mug', detail: 'Draw its outline after breakfast.', minutes: 5 },
    { title: 'Date the drawing', detail: 'Write the date under the sketch.', minutes: 1 },
  ],
  weeklyRoutine: [{ action: 'Sketch a kitchen object', frequency: 'After Saturday breakfast', minutesPerWeek: 5 }],
  minimumVersion: 'Draw the handle of a mug.',
  obstaclePlan: 'If I miss Saturday, draw one outline after Sunday breakfast.',
  milestones: [
    { day: 30, title: 'First page', detail: 'Sketch three objects.' },
    { day: 60, title: 'Second page', detail: 'Sketch three new objects.' },
    { day: 90, title: 'Third page', detail: 'Fill one page with favorite objects.' },
  ],
  reflection: 'Which object made me want to sketch again?',
  encouragement: 'One outline is a start.',
};

describe('copied resolution plan', () => {
  it('includes the ongoing check-in and adjustment after the first 90 days', () => {
    const checkIn = 'On the first Saturday of each month, look through my sketches after breakfast.';
    const adjust = 'Keep the cue if it works. If mornings get busier, try one mug outline instead.';
    const text = planAsText({ ...savedPlan, maintenance: { checkIn, adjust } }, intake);
    expect(text).toContain(`AFTER DAY 90\nWhen to check in\n${checkIn}\n\nWhat to do next\n${adjust}`);
    expect(text.indexOf('AFTER DAY 90')).toBeGreaterThan(text.indexOf('Day 90'));
  });

  it('copies plans saved before maintenance was added without an empty section', () => {
    const text = planAsText(savedPlan, intake);
    expect(text).toContain('Sketch the mug (5 min)');
    expect(text).toContain('HOW TO GET BACK ON TRACK');
    expect(text).not.toContain('AFTER DAY 90');
  });
});
