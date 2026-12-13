// Opt-in. Uses synthetic inputs only, without touching production counters.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QuotaStore } from '../lib/server/store';
import { discover, pitch } from '../lib/server/workshop';
import {
  answers,
  chosenFocus,
  chosenVision,
  chosenGoal,
  MAX_DISCOVERY,
  MIN_DISCOVERY,
  topics,
  first,
  type Turn,
} from '../lib/workshop';
import { localDate } from '../lib/dates';

const cases = [
  { topic: 2, prefer: /mov|mechan|robot|build|kit|every two months|find|beginner/i },
  { topic: 1, prefer: /read|book|funny|sci-fi|library|sample/i },
  { topic: 0, prefer: /park|outside|outdoor|walk|nearby/i },
  { topic: 3, prefer: /family|photo|call|weekend/i },
  { topic: 4, prefer: /outside|quiet|mindful|walk/i },
  { topic: 1, prefer: /learn|language|music|practice/i },
  {
    goal: 'I want to learn to recognize birds by their songs on my morning walks.',
    prefer: /song|bird|listen|walk/i,
  },
  {
    goal: 'I want to try a witty science fiction novella but need help finding one at the library.',
    prefer: /funny|sci-fi|library/i,
  },
  {
    goal: 'I have a copy of All Systems Red and want to read it but I keep reaching for my phone.',
    prefer: /phone|already|own|after dinner/i,
  },
  {
    goal: 'I want to learn a practical skill I can use at work.',
    prefer: /manag|office|report|spreadsheet|data/i,
  },
  {
    goal: 'I teach middle school and want to learn spreadsheet formulas to find gaps in my weekly quiz results.',
    prefer: /spreadsheet|formula|quiz|feedback/i,
  },
];
async function main() {
  if (!process.env.OPENAI_API_KEY)
    throw new Error('Configure the OpenAI key privately before running this test.');
  const directory = mkdtempSync(join(tmpdir(), 'pal-workshop-'));
  const store = new QuotaStore(join(directory, 'test.sqlite3'), {
    dailyMicros: 1_000_000,
    monthlyMicros: 1_000_000,
  });
  try {
    for (const [i, scenario] of cases.entries()) {
      if (process.argv[2] && process.argv[2] !== String(i + 1)) continue;
      const turns: Turn[] = [
        {
          ...first,
          answer: scenario.goal ?? topics[scenario.topic!],
          ...(scenario.goal && { source: 'written' as const }),
        },
      ];
      const minutesPerWeek = 30;
      while (turns.length <= MAX_DISCOVERY) {
        const next = await discover(
          {
            workshop: true,
            answers: answers(turns),
            ambitionFirst: true,
            guided: true,
            focus: chosenFocus(turns),
            vision: chosenVision(turns),
            goal: chosenGoal(turns),
            facts: turns.at(-1)?.facts,
            minutesPerWeek:
              chosenVision(turns) || turns.length >= MAX_DISCOVERY - 1 ? minutesPerWeek : undefined,
            requestId: crypto.randomUUID(),
          },
          store,
        );
        if (next.ready) break;
        const question = next.question;
        if (question.targets && !chosenVision(turns)) throw Error('Premature goal');
        turns.push({
          ...question,
          answer: question.options.find((o) => scenario.prefer.test(o)) ?? question.options[0],
        });
      }
      if (turns.length < MIN_DISCOVERY || turns.length > MAX_DISCOVERY)
        throw Error('Unexpected question count');
      const result = await pitch(
        {
          workshop: true,
          answers: answers(turns),
          guided: true,
          focus: chosenFocus(turns),
          vision: chosenVision(turns),
          goal: chosenGoal(turns),
          minutesPerWeek,
          startDate: localDate(),
          requestId: crypto.randomUUID(),
        },
        store,
      );
      if (!('plan' in result)) throw Error('Unexpected clarification');
      console.log(
        JSON.stringify(
          { scenario: i + 1, questions: turns.length + 2, answers: answers(turns), plan: result.plan },
          null,
          2,
        ),
      );
    }
  } finally {
    console.log(
      'Total reserved and settled USD',
      (
        store.db.prepare('SELECT coalesce(sum(amount_micros),0) AS total FROM reservations').get() as {
          total: number;
        }
      ).total / 1e6,
    );
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'Workshop test failed');
  process.exitCode = 1;
});
