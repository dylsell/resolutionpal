import { describe, expect, it } from 'vitest';
import { addDays } from '../lib/dates';
import { paceFor } from '../lib/pace';
import { setTally } from '../lib/goal';

const start = '2027-01-01';
const week = (index: number) => addDays(start, index * 7);
const walk = { kind: 'weeks', activity: 'Walk', minutes: 10, sessions: 3, count: 44 } as const;
const read = { kind: 'total', unit: 'books', minutesPerUnit: 120, count: 12 } as const;

describe('practice pace', () => {
  it('counts partial days toward the current week without awarding the whole week', () => {
    const values = [
      { week: 0, amount: 3 },
      { week: 1, amount: 1 },
      { week: 3, amount: 2 },
    ];
    const pace = paceFor(walk, values, start, week(3), 30);
    expect(pace.title).toContain('1 more day');
    expect(pace.detail).toContain('6 weeks off');
    const earned = setTally(values, 3, 3);
    expect(paceFor(walk, earned, start, week(3), 30)).toMatchObject({
      title: 'Week earned!',
      detail: pace.detail,
      celebrating: true,
    });
    expect(paceFor(walk, setTally(earned, 1, 3), start, week(3), 30).detail).toContain('7 weeks off');
  });

  it('never suggests stacking several days into the last day of a week', () => {
    const late = paceFor(walk, [], start, addDays(week(12), 6), 30);
    expect(late.title).toContain('A fresh week starts');
    expect(late.detail).toContain('reach 39 weeks');
  });

  it('keeps the original pace for a week earned before an edit', () => {
    const changed = { ...walk, minutes: 15, sessions: 5 };
    const values = [{ week: 3, amount: 3, sessions: 3, minutes: 10 }];
    expect(paceFor(changed, values, start, week(3), 75).title).toBe('Week earned!');
    const next = paceFor(changed, values, start, week(4), 75);
    expect(next.title).toBe('15 min on 5 days this week');
    expect(next.detail).toContain('5 weeks off');
  });

  it('recognizes a future start, 52 full weeks and an early finish', () => {
    expect(paceFor(walk, [], start, '2026-12-31', 30).title).toContain('Jan 1');
    expect(paceFor(walk, [], start, week(52), 30).title).toBe('Your year in numbers');
    const earned = [{ week: 1, amount: 5 }];
    expect(paceFor({ ...walk, count: 1 }, earned, start, week(1), 30).title).toContain('reached');
  });
});

describe('cumulative pace', () => {
  it('allows breaks, adapts to gaps, then honors earlier corrections', () => {
    expect(paceFor(read, [], start, start, 60)).toMatchObject({
      title: 'Try 33 min this week',
      detail: '12 to go · About one every 4 weeks · 8 weeks to spare',
    });
    expect(paceFor(read, [], start, week(22), 60).title).toContain('48 min');
    expect(paceFor(read, [{ week: 2, amount: 4 }], start, week(22), 60).title).toContain('33 min');
  });

  it('caps estimates at the weekly budget when the original target no longer fits', () => {
    const pace = paceFor(read, [], start, week(42), 30);
    expect(pace.title).toBe('Try 30 min this week');
    expect(pace.detail).toContain('2 more could fit');
  });

  it('subtracts work logged this week and celebrates extra finishes', () => {
    const target = { ...read, count: 88, minutesPerUnit: 10 };
    const one = [{ week: 0, amount: 1 }];
    expect(paceFor(target, one, start, start, 30).title).toContain('10 more min');
    expect(paceFor(target, setTally(one, 0, 2), start, start, 30).celebrating).toBe(true);
    expect(paceFor(target, setTally(one, 0, 90), start, start, 30).detail).toContain('2 beyond');
    expect(paceFor(target, setTally(one, 0, 8), start, start, 30).detail).toContain('11 weeks to spare');
    expect(paceFor(target, setTally(one, 0, 87), start, week(1), 30).title).toBe('Try 10 min this week');
  });

  it('supports old goals without timing estimates and the leap year’s last two days', () => {
    const untimed = { ...read, minutesPerUnit: undefined };
    expect(paceFor(untimed, [], start, start, 30).title).not.toContain('min');
    expect(paceFor(read, [], '2028-01-01', '2028-12-31', 30).title).toBe('The final stretch');
    expect(paceFor(read, [], '2028-01-01', '2029-01-01', 30).title).toBe('Your year in numbers');
  });
});
