// Run against the loopback sample provider only. See docs/workshop.md.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' });
const url = 'http://localhost:' + (process.env.PORT || 3000);
const errors = [];
const folder = 'test-results/workshop';
await mkdir(folder, { recursive: true });
const save = (pg, name) => pg.screenshot({ path: folder + '/' + name + '.png' });
const click = (pg, name) => pg.getByRole('button', { name, exact: true }).click();
const saved = (pg) => pg.evaluate(() => JSON.parse(localStorage.getItem('resolutionpal.journey.v1')));
async function fits(pg) {
  const extra = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.equal(extra, 0, 'Horizontal overflow on ' + pg.url());
}
function assertInterview(w) {
  const dimensions = w.turns.map((t) => t.dimension);
  const target = dimensions.indexOf('horizon');
  assert.ok(w.guided && w.turns.length >= 10 && w.turns.length <= 18);
  assert.ok(target >= 0, 'No measured target');
  for (const before of ['personal_value', 'vision', 'experience', 'commitment', 'setting', 'budget']) {
    assert.ok(dimensions.slice(0, target).includes(before), 'Missing before target · ' + before);
  }
  for (const after of ['cue', 'friction', 'recovery', 'support']) {
    assert.ok(dimensions.indexOf(after) > target, 'Missing after target · ' + after);
  }
  assert.ok(dimensions.indexOf('recovery') > dimensions.indexOf('friction'));
}

async function checkBrief(pg, plan) {
  const download = async () => {
    const [file] = await Promise.all([pg.waitForEvent('download'), click(pg, 'Download agent brief (.md)')]);
    assert.match(file.suggestedFilename(), /\.md$/);
    return readFile(await file.path(), 'utf8');
  };
  const basic = await download();
  assert.ok(basic.includes(plan.title) && basic.includes(plan.resolution));
  assert.ok(!basic.includes('MY INTERVIEW NOTES'));
  assert.ok(!basic.includes('Reserve **'), 'An interview does not establish fixed weekdays');
  assert.ok(basic.includes('Ask which days fit this week'));
  await click(pg, 'Customize & preview');
  await click(pg, 'Direct');
  const day = pg.getByRole('combobox', { name: 'Check-in day' });
  const chosen = (Number(await day.inputValue()) + 3) % 7;
  await day.selectOption(String(chosen));
  await pg.getByLabel('Check-in time', { exact: true }).fill('17:45');
  await pg.getByRole('checkbox', { name: /Include interview notes/ }).check();
  await fits(pg);
  await save(pg, 'agent');
  const personal = await download();
  for (const phrase of [
    'MY INTERVIEW NOTES',
    'Coaching style · Direct',
    '17:45',
    plan.context.commitment,
    plan.context.budget,
  ]) {
    assert.ok(personal.includes(phrase), 'Missing in customized brief · ' + phrase);
  }
  const start = personal.match(/Start \*\*(\d{4}-\d{2}-\d{2})\*\* at \*\*17:45/);
  assert.equal(new Date(start[1]).getUTCDay(), chosen);
  assert.ok(!personal.includes('Boston, MA'));
  await pg.getByText('Review full Markdown', { exact: true }).click();
  assert.equal(await pg.getByLabel('Full agent brief').inputValue(), personal);
  // Keep this check local to the browser without touching the user's clipboard.
  await pg.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.testCopy = text;
        },
      },
    });
  });
  await click(pg, 'Copy brief');
  assert.equal(await pg.evaluate(() => window.testCopy), personal);
  await click(pg, 'Close agent instructions');
}

async function checkReset(pg) {
  const previous = await saved(pg);
  await click(pg, 'Start over');
  await pg.getByRole('dialog').waitFor();
  await fits(pg);
  await click(pg, 'Cancel');
  assert.deepEqual(await saved(pg), previous);
  // A second editor must drop its stale answers when the home tab resets.
  const other = previous?.workshop && !previous.plan ? await pg.context().newPage() : null;
  if (other) {
    await other.goto(url + '/start');
    await other.getByText('Question 2', { exact: true }).waitFor();
  }
  await click(pg, 'Start over');
  await click(pg, 'Erase and start over');
  await pg.getByText('Question 1', { exact: true }).waitFor();
  await pg.reload();
  await pg.getByText('Question 1', { exact: true }).waitFor();
  if (other) {
    await other.waitForURL(url + '/');
    await other.locator('.topic').first().waitFor();
    await other.close();
  }
  const fresh = await saved(pg);
  assert.ok(!fresh?.plan && !fresh?.workshop && !fresh?.quick && !fresh?.quickDraft && !fresh?.adaptive);
}

async function flow(n, width) {
  const context = await browser.newContext({
    viewport: { width, height: 880 },
    reducedMotion: n === 2 ? 'no-preference' : 'reduce',
  });
  const pg = await context.newPage();
  pg.setDefaultTimeout(10000);
  pg.on('pageerror', (e) => errors.push(String(e)));
  pg.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url() + ' ' + r.status());
  });
  const requests = [];
  pg.on('request', (r) => {
    if (r.method() === 'POST' && r.url().startsWith(url + '/api/'))
      requests.push({ path: new URL(r.url()).pathname, data: r.postDataJSON() });
  });
  await pg.goto(url);
  await pg.locator('.demo-note').waitFor(); // Do not run the samples against a paid key.
  await pg.evaluate(() => document.fonts.ready);
  await fits(pg);
  if (n <= 2) await save(pg, 'home-' + width);
  if (n === 6) {
    await pg.locator('.mast-action').click();
    await pg
      .locator('.own textarea')
      .fill('I would like to sketch architectural shadows in my neighborhood.');
    await pg.locator('.own button').click();
  } else if (n === 0) {
    await pg.locator('.topic').first().click();
  } else {
    await pg.locator('.mast-action').click();
    await pg.locator('.picks.topics button').nth(n).click();
  }
  let last;
  if (n === 6) {
    // Exercise the longest possible interview with synthetic missing decisions.
    await pg.route('**/api/question', async (route) => {
      const response = await route.fetch();
      const result = await response.json();
      const count = route.request().postDataJSON().answers.length;
      if (result.ready && count < 18) {
        await route.fulfill({
          json: {
            ready: false,
            question: {
              question: 'Another detail for test round ' + count + '?',
              options: ['Keep it', 'Try again', 'Choose another'],
              dimension: 'adaptation',
            },
          },
        });
      } else await route.fulfill({ response });
    });
  }
  for (let i = 2; i <= 20; i++) {
    await pg.getByText('Question ' + i, { exact: true }).waitFor();
    await fits(pg);
    if (n === 2 && i === 2) {
      await pg.locator('.pull').click();
      await pg.locator('.wild').waitFor();
      await save(pg, 'hat');
    }
    if (n === 3 && i === 7) {
      // Alter an early decision and check the time and target are rebuilt from that point.
      for (let j = 6; j >= 4; j--) {
        await click(pg, 'Back');
        await pg.getByText('Question ' + j, { exact: true }).waitFor();
      }
      await pg.locator('.picks button').nth(2).click();
      await pg.getByText('Question 5', { exact: true }).waitFor();
      assert.equal((await saved(pg)).workshop.minutes, undefined);
      await click(pg, '30 minutes');
      await pg.getByText('Question 6', { exact: true }).waitFor();
      await pg.locator('.picks button').first().click();
      await pg.getByText('Question 7', { exact: true }).waitFor();
    }
    if (n === 1 && i === 6) {
      await pg.reload();
      await pg.getByText('Question 6', { exact: true }).waitFor();
      await click(pg, 'Back');
      await pg.getByText('Question 5', { exact: true }).waitFor();
      await click(pg, '1 hour');
      await pg.getByText('Question 6', { exact: true }).waitFor();
    }
    if (i === 4) {
      await pg.getByText('Picture your year').waitFor();
      if (n === 2) {
        await pg.waitForTimeout(400);
        await save(pg, 'maker-vision');
      }
    }
    if (i === 5) await click(pg, '30 minutes');
    else if (await pg.locator('.dates').count()) {
      last = i;
      await pg.locator('.dates button').first().click();
      break;
    } else {
      const dimension = (await saved(pg)).workshop.turns.at(-1).dimension;
      if (n === 0 && dimension === 'horizon') {
        await pg.getByText('Pal’s pick', { exact: true }).waitFor();
        await save(pg, 'walking-options');
      }
      if (n === 0 && dimension === 'recovery') await save(pg, 'walking-restart');
      if (n === 2 && dimension === 'budget') {
        await pg.waitForTimeout(300);
        await save(pg, 'interview');
      }
      if (n === 2 && dimension === 'budget')
        await pg.locator('.picks button').filter({ hasText: 'Up to $60 total' }).click();
      else await pg.locator('.picks button').first().click();
    }
  }
  if (n === 6) assert.equal(last, 20);
  assert.ok(last >= 12 && last <= 20);
  await pg.getByText('All set!', { exact: true }).waitFor();
  if (n === 0) await save(pg, 'walking-review');
  if (n === 1 || n === 2) {
    const search = pg.getByRole('checkbox', { name: 'Find it for me' });
    assert.equal(await search.isChecked(), false);
    await search.check();
    if (n === 1) {
      const city = pg.getByLabel(/City or neighborhood/);
      await city.fill('123 Main Street');
      await click(pg, 'Reveal my resolution');
      await pg.getByRole('alert').filter({ hasText: 'add a city' }).waitFor();
      await city.fill('Boston, MA');
      await fits(pg);
      await save(pg, 'nearby');
    }
  }
  assert.ok(!requests.some((r) => r.path === '/api/resources'));
  await click(pg, 'Reveal my resolution');
  await pg.locator('.parchment').waitFor();
  await fits(pg);
  const pitch = await saved(pg);
  assert.equal(pitch.workshop.turns.length, last - 2);
  if (n === 1) assert.equal(pitch.intake.minutesPerWeek, 60);
  assertInterview(pitch.workshop);
  const questions = requests.filter((r) => r.path === '/api/question');
  for (let i = 1; i <= pitch.workshop.turns.length; i++) {
    const expected = pitch.workshop.turns.slice(0, i).map((t) => t.answer);
    const sent = questions.findLast((r) => r.data.answers.length === i);
    assert.deepEqual(
      sent?.data.answers.map((t) => t.answer),
      expected,
    );
  }
  assert.deepEqual(
    pitch.workshop.turns.slice(1, 5).map((t) => t.dimension),
    ['outcome', 'personal_value', 'vision', 'experience'],
  );
  if (n !== 0 && n !== 4) assert.equal(pitch.workshop.turns[5].dimension, 'resources');
  for (const name of ['support', 'commitment', 'setting', 'budget', 'friction', 'recovery'])
    assert.equal(pitch.plan.context[name], pitch.workshop.turns.find((t) => t.dimension === name).answer);
  const lookups = requests.filter((r) => r.path === '/api/resources');
  assert.equal(lookups.length, n === 1 || n === 2 ? 1 : 0);
  if (n === 1) {
    assert.equal(lookups[0].data.area, 'Boston, MA');
    assert.deepEqual(Object.keys(lookups[0].data).sort(), ['area', 'query', 'requestId']);
    assert.ok(!JSON.stringify(requests.filter((r) => r.path !== '/api/resources')).includes('Boston, MA'));
    assert.equal(pitch.plan.chosenResource.sourceUrl, 'https://www.bpl.org/');
    assert.ok(!JSON.stringify(pitch).includes('Boston, MA'));
  }
  const goal = pitch.plan.goal;
  assert.ok(goal);
  assert.equal(goal.kind, n === 5 ? 'once' : n === 2 ? 'total' : 'weeks');
  if (n !== 6) assert.equal(new Set(pitch.workshop.turns.map((t) => t.dimension)).size, last - 2);
  if (goal.kind === 'weeks') {
    assert.equal(goal.count, 40);
    assert.equal(pitch.plan.weeklyRoutine[0].minutesPerWeek, goal.sessions * goal.minutes);
  }
  if (n === 2) {
    assert.equal(pitch.plan.yearPath.stages.length, 6);
    assert.equal(new Set(pitch.plan.yearPath.stages.map((s) => s.title)).size, 6);
    assert.deepEqual(
      pitch.plan.yearPath.stages.map((s) => s.throughMonth),
      [2, 4, 6, 8, 10, 12],
    );
    assert.match(pitch.plan.chosenResource.sourceUrl, /pololu/);
    assert.ok(lookups[0].data.query.includes('$60 total'));
    await pg.waitForTimeout(800);
    await save(pg, 'reveal');
    await pg.locator('.glimpse summary').click();
    for (const intent of ['Try another idea', 'Change the ambition', 'Change my first step']) {
      await click(pg, intent);
      if (intent === 'Change the ambition') await click(pg, 'Make it gentler');
      await pg.getByRole('button', { name: 'Undo', exact: true }).waitFor();
      if (intent === 'Change the ambition') assert.equal((await saved(pg)).plan.goal.count, 5);
      await click(pg, 'Undo');
      await pg.getByText('Original version restored.').waitFor();
    }
  }
  await click(pg, 'This is my resolution');
  await pg.locator('.weekly').waitFor();
  await fits(pg);
  console.log(width, pitch.plan.title, pitch.plan.firstWeek[0].detail);
  if (n === 2 || n === 1) await save(pg, 'visit-' + width);
  if (n === 1) await checkBrief(pg, pitch.plan);
  if (n === 5) {
    await click(pg, 'I finished my project');
    await pg.getByText('You reached your finish').waitFor();
    await click(pg, 'Reopen my project');
  } else {
    const times = goal.kind === 'weeks' ? goal.sessions : 1;
    const log = goal.kind === 'weeks' ? 'Log a day' : 'Add one';
    assert.equal(await pg.getByRole('button', { name: 'I did it', exact: true }).count(), 0);
    for (let j = 0; j < times; j++) {
      await click(pg, log);
      const checked = (await saved(pg)).plan.companion;
      assert.equal(checked.tallies[0].amount, j + 1);
      assert.equal(checked.weeks.length, 1);
      assert.equal(checked.weeks[0].outcome, 'full');
      if (n === 0 && j === 0) await save(pg, 'walking-progress');
    }
    await pg.reload();
    await pg
      .locator('.meter-total b')
      .getByText(/^1 \/ /)
      .waitFor();
    await click(pg, 'Subtract one');
    await pg
      .locator('.meter-total b')
      .getByText(/^0 \/ /)
      .waitFor();
    await click(pg, log);
    await click(pg, 'Roadmap');
    await pg.locator('.year-checkpoint-response summary').click();
    await click(pg, 'I reached it');
    await click(pg, 'Today');
    await click(pg, 'I got stuck');
    await pg.getByText('Rethink this step with Pal').click();
    await click(pg, 'Too little time');
    await pg.getByText(/New approach/).waitFor();
    await pg.reload();
    await pg.getByText(/New approach/).waitFor();
    assert.equal((await saved(pg)).plan.yearProgress.checkIns.length, 1);
    assert.equal((await saved(pg)).plan.companion.weeks.length, 1);
    await click(pg, 'I did a little');
    await pg.locator('.trophies summary').click();
    await click(pg, 'Made a resolution');
    await pg.locator('.trophies summary').click();
    assert.equal((await saved(pg)).plan.companion.weeks.length, 1);
    await click(pg, 'Roadmap');
    if (pitch.plan.firstWeek[0].kind === 'acquire')
      await pg.locator('.action-completion button').first().click();
    await pg.locator('.now-card .action-completion button').first().click();
    assert.ok((await saved(pg)).plan.firstWeekProgress.firstPracticeOn);
    await click(pg, 'Reminders');
    await pg.getByRole('checkbox', { name: 'Include a weekly check-in' }).check();
    for (const which of ['.plan-export-calendar', '.plan-export-actions .button-outline']) {
      const [file] = await Promise.all([pg.waitForEvent('download'), pg.locator(which).click()]);
      const text = await readFile(await file.path(), 'utf8');
      if (file.suggestedFilename().endsWith('.ics')) {
        assert.ok(text.includes('BEGIN:VCALENDAR') && !text.includes(pitch.plan.title));
      } else {
        assert.ok(
          text.includes(pitch.plan.title) &&
            text.includes('MY CHECK-INS') &&
            text.includes('MY WEEKLY TOTALS'),
        );
        if (n === 2) assert.ok(text.includes('pololu.com'));
      }
    }
  }
  if (n === 2) await pg.pdf({ path: folder + '/resolution.pdf', format: 'A4', printBackground: true });
  await fits(pg);
  if (n === 0 || n === 5) await checkReset(pg);
  else {
    pg.once('dialog', (d) => d.accept());
    await click(pg, 'Clear my plan');
  }
  await pg.getByText('Question 1', { exact: true }).waitFor();
  assert.ok(!(await saved(pg))?.plan);
  if (n === 0) {
    await pg.goto(url);
    await pg.getByRole('link', { name: 'Make it mine' }).click();
    await pg.getByText('Question 2', { exact: true }).waitFor();
    const first = (await saved(pg)).workshop.turns[0];
    assert.equal(first.answer, 'Read for pleasure');
    assert.equal(first.source, 'written');
    await pg.goto(url);
    await checkReset(pg);
  }
  await context.close();
}
// Exercise an initially vague work goal, its tap-only alternative, and a
// sentence that already contains a job, a use and a skill.
async function career(mode) {
  const pg = await browser.newPage({
    viewport: { width: mode === 'taps' ? 1024 : 390, height: 860 },
    reducedMotion: 'reduce',
  });
  pg.setDefaultTimeout(12000);
  pg.on('pageerror', (e) => errors.push(String(e)));
  pg.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url() + ' ' + r.status());
  });
  await pg.goto(url + '/start');
  await pg.locator('.demo-note').waitFor();
  const rich = mode === 'rich';
  const taps = mode === 'taps';
  const tool = mode === 'tool';
  let writtenPrompts = 0,
    count = 0;
  const next = async () => {
    count++;
    await pg.getByText('Question ' + count, { exact: true }).waitFor();
    await pg.locator('.answer-panel').waitFor();
    await fits(pg);
    if (await pg.locator('.open-answer').count()) writtenPrompts++;
  };
  const type = async (value) => {
    const field = pg.getByRole('textbox', { name: 'My own answer' });
    await field.fill(value);
    await field.press('Enter');
  };
  const tap = async () => pg.locator('.picks button').first().click();
  await next();
  if (taps) {
    await pg.locator('.picks button').nth(1).click();
    await next();
    await pg.getByText('Learn a skill for my job', { exact: true }).click();
  } else
    await type(
      rich
        ? 'I teach middle school and want to learn spreadsheet formulas to find gaps in my weekly quiz results.'
        : tool
          ? 'I want to get better at Excel formulas for work.'
          : 'I want a practical skill I can use at work.',
    );
  await next();
  if (!rich) {
    await pg.getByText('What kind of work do you do?').waitFor();
    if (tool) await pg.getByText('I teach a class', { exact: true }).click();
    else if (!taps) {
      await save(pg, 'career-role');
      await type('Store manager');
    } else await tap();
    await next();
    if (tool) await pg.getByText('Spot gaps in weekly quiz results', { exact: true }).waitFor();
    else await pg.getByText('Find stock discrepancies', { exact: true }).waitFor();
    if (!taps && !tool) {
      await pg.reload();
      await pg.getByText('Question ' + count, { exact: true }).waitFor();
      await click(pg, 'Back');
      await pg.getByText('Question ' + (count - 1), { exact: true }).waitFor();
      assert.equal(await pg.locator('.open-answer textarea').inputValue(), 'Store manager');
      await type('I teach a class');
      await pg.getByText('Spot gaps in weekly quiz results', { exact: true }).waitFor();
      assert.equal(await pg.getByText('Find stock discrepancies', { exact: true }).count(), 0);
      await save(pg, 'career-use');
    }
    await tap();
    await next();
    if (!tool) {
      await pg.getByText('Spreadsheet formulas', { exact: true }).waitFor();
      if (taps) await tap();
      else await type('Excel formulas');
      await next();
    }
    await pg.getByText('What difference would that make to your day?').waitFor();
    await tap();
    await next();
  }
  await pg.getByText('Picture your year').waitFor();
  assert.equal(await pg.locator('.open-answer').count(), 0);
  if (mode === 'mixed') await save(pg, 'career-vision');
  await tap();
  await next();
  await click(pg, '30 minutes');
  while (count < 20) {
    await next();
    if (await pg.locator('.dates').count()) {
      await pg.locator('.dates button').first().click();
      break;
    }
    await tap();
  }
  await pg.getByText('All set!', { exact: true }).waitFor();
  assert.ok(count >= 12 && count <= 20);
  assert.ok(5 * writtenPrompts <= 3 * count);
  const w = (await saved(pg)).workshop;
  assertInterview(w);
  assert.equal(w.turns.filter((t) => t.dimension === 'role').length, rich ? 0 : 1);
  assert.equal(w.turns.filter((t) => t.dimension === 'skill').length, rich || tool ? 0 : 1);
  if (rich) {
    assert.equal(w.turns[1].dimension, 'vision');
    assert.equal(
      w.turns.find((t) => t.dimension === 'personal_value').answer,
      'Give students faster feedback',
    );
  }
  if (taps) assert.ok(w.turns.every((t) => !t.source));
  await click(pg, 'Reveal my resolution');
  await pg.locator('.parchment').waitFor();
  const plan = (await saved(pg)).plan;
  assert.match(plan.resolution, /formulas/i);
  assert.match(plan.why, taps ? /retail store/i : /teach/i);
  if (rich) assert.match(plan.why, /faster feedback/);
  assert.match(plan.firstWeek[0].detail, taps ? /stock discrepancies/i : /quiz results/i);
  await fits(pg);
  if (mode === 'mixed') await save(pg, 'career-pitch');
  console.log('Career', mode, writtenPrompts + ' open prompts / ' + count, plan.resolution);
  await pg.close();
}
try {
  for (const mode of ['mixed', 'taps', 'rich', 'tool']) await career(mode);
  if (!process.env.CAREER_ONLY)
    for (const i of [5, 6, 2, 1, 0, 3, 4]) await flow(i, [320, 390, 1366, 768, 414, 960, 360][i]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
