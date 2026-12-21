// Synthetic journeys only. No AI, external calendar or production counters.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';

const base = 'http://localhost:' + (process.env.PORT ?? 3007);
const out = 'test-results/quick';
const key = 'resolutionpal.journey.v1';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' });
await mkdir(out, { recursive: true });
const errors = [];
const events = [];
async function page(width) {
  const p = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/api/**', (route) => {
    const req = route.request();
    if (!req.url().endsWith('/api/events')) {
      errors.push('Unexpected API call ' + req.url());
      return route.abort();
    }
    const data = req.postDataJSON();
    assert.deepEqual(Object.keys(data).sort(), ['campaign', 'event']);
    events.push(data.event);
    return route.fulfill({ json: { ok: true } });
  });
  return p;
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
const saved = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
async function capture(p, label) {
  await p.evaluate(() => document.fonts.ready);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, label);
  await p.screenshot({ path: out + '/' + label + '.png' });
}
async function build(width) {
  const p = await page(width);
  await p.goto(base);
  await p.locator('img.landscape').evaluate((img) => img.decode());
  await capture(p, 'home-' + width);
  await p.locator('.topic').nth(1).click();
  await p.locator('button').filter({ hasText: 'Read for pleasure' }).click();
  await click(p, '15');
  await click(p, 'Wednesday');
  await capture(p, 'schedule-' + width);
  await p.reload();
  await click(p, 'Test my plan');
  await click(p, 'Low energy');
  await click(p, 'Edit');
  await p.getByRole('textbox', { name: 'My two-minute step' }).fill('Read the first line.');
  await p.getByPlaceholder('I want to…').fill('Share more stories.');
  await capture(p, 'review-' + width);
  await click(p, 'Save my resolution');
  await p.locator('.mission').waitFor();
  await p.reload();
  await p.locator('.mission').waitFor();
  const initial = await saved(p);
  assert.equal(initial.plan.why, 'Share more stories.');
  assert.equal(initial.plan.minimumVersion, 'Read the first line.');
  assert.equal(initial.plan.goal.minutes, 15);
  assert.equal(initial.plan.goal.sessions, 2);
  await capture(p, 'today-' + width);
  await p.locator('.mission .magic').click();
  await click(p, 'Start timer');
  await click(p, 'Pause');
  await click(p, 'Next step');
  await capture(p, 'session-' + width);
  await p.keyboard.press('Escape');
  assert.deepEqual((await saved(p)).plan, initial.plan);
  await p.locator('.mission .tiny-session').click();
  await p.getByText('Read the first line.', { exact: true }).first().waitFor();
  await click(p, 'Log my tiny step');
  await click(p, 'Back to my plan');
  assert.equal((await saved(p)).plan.companion.weeks[0].outcome, 'little');
  assert.ok(!(await saved(p)).plan.companion.tallies);
  await p.locator('.mission .magic').click();
  await p.getByRole('checkbox', { name: 'I reached 15 minutes today' }).check();
  await click(p, 'Log my day');
  await click(p, 'Back to my plan');
  await p.locator('.mission .magic').click();
  assert.equal(await p.getByRole('checkbox', { name: /minutes today/ }).count(), 0);
  await click(p, 'Exit without logging');
  assert.equal((await saved(p)).plan.companion.tallies[0].amount, 1);
  await p.getByRole('link', { name: 'Edit my plan' }).click();
  await click(p, '5');
  await click(p, 'Test my plan');
  await click(p, 'Save changes');
  await click(p, 'Roadmap');
  await capture(p, 'roadmap-' + width);
  assert.equal((await saved(p)).plan.companion.tallies[0].amount, 1);
  await click(p, 'Reminders');
  await capture(p, 'reminders-' + width);
  const download = async (name) => {
    const [file] = await Promise.all([p.waitForEvent('download'), click(p, name)]);
    return await file.path();
  };
  const calendar = await readFile(await download('Download calendar (.ics)'), 'utf8');
  assert.equal(calendar.match(/SUMMARY:Resolution Pal: Practice time/g)?.length, 2);
  assert.ok(!calendar.includes('Read for pleasure'));
  const path = await download('Download backup');
  const snapshot = await saved(p);
  p.once('dialog', (d) => d.accept());
  await click(p, 'Clear my plan');
  await p.waitForURL(base + '/');
  assert.ok(!(await saved(p))?.plan);
  await p.locator('input[type=file]').setInputFiles(path);
  await click(p, 'Replace and restore');
  await p.locator('.mission').waitFor();
  await p.reload();
  assert.deepEqual((await saved(p)).plan, snapshot.plan);
  await p.close();
  console.log(width, '→ practice, edit, reminders, clear and restore passed');
}
async function comeback() {
  const p = await page(390);
  await p.clock.setFixedTime(new Date(2027, 0, 2, 14));
  await p.goto(base + '/quick?idea=3');
  await click(p, 'Test my plan');
  await click(p, 'Save my resolution');
  await p.locator('.mission .magic').click();
  await p.locator('dialog input[type=checkbox]').check();
  await click(p, 'Log my day');
  await click(p, 'Back to my plan');
  await p.clock.setFixedTime(new Date(2027, 4, 1, 14));
  await p.reload();
  await p.getByText('Ease back in.').waitFor();
  await capture(p, 'restart');
  await p.getByRole('link', { name: /Adjust my schedule/ }).click();
  await click(p, 'Fit the time left in my year');
  await p.getByText(/29 of 52 weeks .*6 weeks off/).waitFor({ state: 'attached' });
  await click(p, 'Wednesday');
  await click(p, 'Friday');
  await capture(p, 'adjust');
  await click(p, 'Test my plan');
  await click(p, 'Save changes');
  await p.locator('.mission').waitFor();
  const { plan } = await saved(p);
  assert.equal(plan.goal.count, 29);
  assert.equal(plan.goal.sessions, 1);
  assert.equal(plan.companion.tallies[0].sessions, 3);
  assert.equal(plan.companion.tallies[0].amount, 1);
  await p.close();
  console.log('Four-month gap → adjusted target with original progress retained');
}

async function fullYear() {
  const p = await page(390);
  const monday = (week) => new Date(2027, 0, 4 + 7 * week, 18);
  await p.clock.setFixedTime(monday(0));
  await p.goto(base + '/quick?idea=3');
  await click(p, 'Wednesday');
  await click(p, 'Friday');
  await click(p, 'Test my plan');
  await click(p, 'Save my resolution');
  await p.locator('.mission').waitFor();
  // Take eight weeks off and make the 44th visit in week 52.
  for (let week = 0; week < 52; week++) {
    if (week >= 20 && week < 28) continue;
    await p.clock.setFixedTime(monday(week));
    await p.reload();
    await click(p, 'Log a day');
    await p.waitForFunction(
      ({ key, count }) => JSON.parse(localStorage.getItem(key)).plan.companion.tallies?.length === count,
      { key, count: week + 1 - (week >= 28 ? 8 : 0) },
    );
    if (week < 51) assert.equal(await p.getByText('Target reached!').count(), 0);
  }
  await p.reload();
  await p.getByText('Target reached!').waitFor();
  await capture(p, 'finish');
  await p.clock.setFixedTime(monday(53));
  await p.reload();
  await p.getByText('Your year in review').waitFor();
  assert.equal((await saved(p)).plan.companion.tallies.length, 44);
  await p.close();
  console.log('Full year → target reached on week 52 and remembered in year review');
}

async function custom() {
  const p = await page(390);
  await p.goto(base + '/quick');
  const field = p.locator('#activity');
  await field.fill('get fit');
  await p.getByRole('button', { name: 'Take a walk' }).waitFor();
  await field.fill('Practice guitar');
  await field.press('Enter');
  await click(p, 'Tomorrow');
  await click(p, 'Test my plan');
  await click(p, 'Save my resolution');
  await p.locator('.mission').waitFor();
  assert.equal((await saved(p)).plan.title, 'Practice guitar');
  assert.equal(await p.getByRole('button', { name: 'Log a day' }).count(), 0);
  await p.close();
}
try {
  for (const width of [390, 1366, 320]) await build(width);
  await comeback();
  await custom();
  await fullYear();
  assert.deepEqual(errors, []);
  for (const event of [
    'session_opened',
    'session_logged',
    'first_practice_week_one',
    'smaller_attempted',
    'quick_saved',
    'target_reached',
  ])
    assert.ok(events.includes(event), event);
  console.log('Quick planner verified with no generation requests.');
} finally {
  await browser.close();
}
