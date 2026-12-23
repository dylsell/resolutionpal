import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { focusGap, focusKind, hasEvidence, specific, type Focus } from '../lib/focus';
import { exploration, workshopPlan, workshopQuestion } from '../lib/workshop-schema';
import { exploreNext, offerGoal, type DiscoveryRequest } from '../lib/server/workshop';
import { needsGoal } from '../lib/server/agenda';
import {
  blank,
  changeAnswer,
  deepen,
  chosenFocus,
  first,
  openAt,
  validWorkshop,
  type Turn,
} from '../lib/workshop';
import { goalLabel, type Goal, type Vision } from '../lib/goal';

const topic = { question: first.question, answer: 'Read or learn' };
const purpose = {
  question: 'Which direction?',
  answer: 'A practical skill I can use at work',
  dimension: 'outcome',
} as const;
const role = {
  question: 'What do you do?',
  answer: 'I teach middle school',
  source: 'written',
  dimension: 'role',
} as const;
const task = {
  question: 'What would you change?',
  answer: 'Find gaps in quiz results',
  dimension: 'application',
} as const;
const ability = {
  question: 'What would you like to learn?',
  answer: 'Excel formulas',
  source: 'written',
  dimension: 'skill',
} as const;
const reason = {
  question: 'Why?',
  answer: 'Spend less time checking scores',
  dimension: 'personal_value',
} as const;
const intro = [topic, purpose, role, task, ability, reason];
const full: Focus = {
  kind: 'work_skill',
  role: 'teach middle school',
  application: 'quiz results',
  subject: 'Excel formulas',
  reason: 'less time checking scores',
};
const vision: Vision = {
  title: 'Use Excel formulas to plan what to reteach',
  kind: 'milestone',
  prerequisite: 'none',
};
const visions: z.infer<typeof exploration>['next'] = {
  dimension: 'vision',
  question: 'Where would you like to be in a year?',
  reaction: 'What a way to help your students!',
  visions: [
    vision,
    { ...vision, title: 'Create a quiz results tracker' },
    { ...vision, title: 'Share reusable Excel formulas with colleagues' },
  ],
};
const selected = { dimension: 'vision', question: visions.question, answer: vision.title } as const;
const baseline = {
  dimension: 'experience',
  question: 'Where are you starting from?',
  answer: 'I can add a column.',
} as const;
const req = (answers: DiscoveryRequest['answers']): DiscoveryRequest => ({
  ambitionFirst: true,
  guided: true,
  workshop: true,
  answers,
  requestId: crypto.randomUUID(),
});
const fullReq = { ...req([...intro, selected, baseline]), vision, minutesPerWeek: 30, focus: full };
const target = {
  kind: 'total',
  unit: 'independently checked quiz reports',
  count: 12,
  minutesPerUnit: 45,
} satisfies Goal;
const offer = {
  question: 'How many would you like to check?',
  reaction: 'Room for school breaks!',
  targets: [target, { ...target, count: 8 }, { ...target, count: 6 }],
};

describe('what Pal knows before it recommends a goal', () => {
  it('blocks the v3.3 screenshot even if the model mistakenly calls it an activity', () => {
    const opening = req([topic, purpose]);
    const mistaken = { ...full, kind: 'activity' as const, subject: purpose.answer };
    expect(focusKind(opening.answers, 'activity')).toBe('work_skill');
    expect(specific(purpose.answer)).toBe(false);
    expect(() => exploreNext(opening, { next: visions, learned: [], focus: mistaken })).toThrow(
      'Missing focus role',
    );
    expect(() =>
      exploreNext(req([topic, purpose, role]), { next: visions, learned: [], focus: mistaken }),
    ).toThrow('Missing focus skill');
    expect(() =>
      exploreNext(req([topic, purpose, role, ability]), { next: visions, learned: [], focus: full }),
    ).toThrow('Missing focus application');
    expect(needsGoal({ ...opening, minutesPerWeek: 30 })).toBe(false);
    expect(
      workshopQuestion.safeParse({ ...fullReq, focus: { ...full, subject: 'practical skill' } }).success,
    ).toBe(false);
  });
  it('requires evidence in answers and ignores a role or an ability hidden in the question', () => {
    const fake = [topic, { question: 'Do you use Excel formulas?', answer: 'I prefer a different tool' }];
    expect(hasEvidence(fake, 'Excel formulas')).toBe(false);
    expect(hasEvidence(fake, topic.answer)).toBe(false);
    expect(hasEvidence(fake, 'prefer')).toBe(true);
    expect(hasEvidence(fake, 'ref')).toBe(false);
    expect(focusGap({ ...full, role: 'accountant' }, intro)).toBe('role');
    expect(focusGap({ ...full, application: 'Excel formulas' }, intro)).toBe('application');
    expect(focusGap({ ...full, reason: null }, intro)).toBe('personal_value');
    expect(workshopQuestion.safeParse({ ...fullReq, focus: { ...full, role: 'accountant' } }).success).toBe(
      false,
    );
  });
  it('uses a single rich answer without repeating discovery and drops unsupported model quotes', () => {
    const opening = req([
      {
        question: first.question,
        source: 'written',
        answer:
          'I teach middle school and want to use Excel formulas for quiz results to spend less time checking scores.',
      },
    ]);
    const next = exploreNext(opening, { next: visions, focus: full, learned: [] });
    expect(next).toMatchObject({ ready: false, question: { dimension: 'vision', focus: full } });
    const question = {
      dimension: 'role',
      question: role.question,
      decision: 'Work context',
      options: ['I plan events', 'I manage inventory', 'I teach students'],
      reaction: 'Tell me a bit more!',
      art: [],
      prop: 'star',
      style: 'choice',
      hatIdea: null,
    } as const;
    expect(
      exploreNext(req([topic, purpose]), exploration.parse({ next: question, focus: full, learned: [] })),
    ).toMatchObject({
      question: { dimension: 'role', focus: { role: null, subject: null, application: null } },
    });
    const broadSuggestions = { ...question, options: ['Office tasks', 'Other work', 'Not sure yet'] };
    expect(() =>
      exploreNext(req([topic, purpose]), exploration.parse({ next: broadSuggestions, focus: full, learned: [] })),
    ).toThrow('Missing focus role');
    const skillQuestion = {
      ...question,
      dimension: 'skill',
      question: 'Which skill would make your work easier?',
      options: ['Excel formulas', 'Data visualization', 'Writing clear instructions'],
    };
    expect(exploreNext(req([topic, purpose, role]), exploration.parse({
      next: skillQuestion, focus: { ...full, role: null }, learned: [],
    }))).toMatchObject({ question: { dimension: 'skill', focus: { role: role.answer } } });
    expect(() =>
      exploreNext(opening, exploration.parse({ next: question, focus: full, learned: [] })),
    ).toThrow('Offer a vision');
  });
  it('asks about work even if someone names a tool without explicitly saying skill', () => {
    for (const answer of ['Learn SQL for my next job', 'Get better at Excel for work']) {
      const a = [{ question: first.question, answer, source: 'written' }];
      expect(focusKind(a, 'activity')).toBe('work_skill');
      expect(focusGap({ ...full, kind: 'activity', subject: answer, role: null }, a)).toBe('role');
    }
    expect(focusKind([{ source: 'written', answer: 'Learn guitar after work' }], 'skill')).toBe('skill');
  });
  it('does not demand a job just because someone walks after work, reads for fun or manages expenses', () => {
    for (const subject of ['Walk after work', 'Read mysteries', 'Track my spending']) {
      const a = [{ question: 'Why?', answer: subject + ' for peace of mind', source: 'written' }];
      expect(
        focusGap({ kind: 'activity', subject, reason: 'peace of mind', role: null, application: null }, a),
      ).toBeUndefined();
    }
    expect(
      focusGap(
        {
          kind: 'skill',
          subject: 'guitar chords',
          reason: 'play for friends',
          role: null,
          application: 'campfire songs',
        },
        [
          {
            answer: 'I want to learn guitar chords for campfire songs and play for friends',
            source: 'written',
          },
        ],
      ),
    ).toBeUndefined();
  });
  it('protects measured targets, plans and edits from generic or stale context', () => {
    expect(needsGoal(fullReq)).toBe(false);
    expect(needsGoal({ ...fullReq, answers: [...fullReq.answers,
      { dimension: 'commitment', question: 'What comes first?', answer: 'Grading' },
      { dimension: 'setting', question: 'Where?', answer: 'My classroom' },
      { dimension: 'budget', question: 'Any spending?', answer: 'Free only' },
    ] })).toBe(true);
    expect(offerGoal(fullReq, offer)).toMatchObject({ question: { options: offer.targets.map(goalLabel) } });
    for (const unit of ['practical skill project', 'Excel projects', 'small case studies']) {
      expect(() =>
        offerGoal(fullReq, { ...offer, targets: offer.targets.map((g) => ({ ...g, unit })) }),
      ).toThrow();
    }
    const { ambitionFirst: _flag, ...planFields } = fullReq;
    const body = {
      ...planFields,
      startDate: '2027-01-01',
      goal: target,
      answers: [
        ...fullReq.answers,
        { question: offer.question, answer: goalLabel(target), dimension: 'horizon' },
        { question: 'When?', answer: 'Friday', dimension: 'cue' },
      ],
    };
    expect(workshopPlan.safeParse(body).success).toBe(true);
    expect(workshopPlan.safeParse({ ...body, focus: undefined }).success).toBe(false);
    expect(workshopPlan.safeParse({ ...body, focus: { ...full, role: 'Friday' } }).success).toBe(false);
    const turns: Turn[] = [
      ...intro.map((t) => ({ ...t, options: [t.answer, 'Other'] })),
      { ...selected, options: visions.visions.map((v) => v.title), visions: visions.visions, focus: full },
    ];
    const restart = deepen({ turns, position: turns.length - 1, page: 'review', minutes: 30 });
    expect(restart.guided).toBe(true);
    expect(restart.turns.map((t) => t.answer)).toEqual(intro.map((t) => t.answer));
    expect(restart.minutes).toBeUndefined();
    expect(chosenFocus(restart.turns)).toBeUndefined();
    expect(validWorkshop(restart)).toBe(true);
    const edited = changeAnswer({ ...blank(), turns, position: 2, minutes: 30 }, 'Retail manager', 'written');
    expect(chosenFocus(edited.turns)).toBeUndefined();
    expect(edited.minutes).toBeUndefined();
    expect(validWorkshop(edited)).toBe(true);
  });
});

describe('the interview mix', () => {
  it('counts open prompts even when people tap suggestions, across all permitted lengths', () => {
    for (let total = 12; total <= 20; total++) {
      const turns = Array.from({ length: total - 2 }, () => ({ dimension: 'outcome' as const }));
      const modes = turns.map((_, i) => openAt(turns, i));
      expect(modes.filter(Boolean).length).toBe(Math.floor((3 * total) / 5));
      expect(total - modes.filter(Boolean).length).toBeGreaterThanOrEqual(0.4 * total);
      const answers = turns.map((t, i) => ({
        ...t,
        question: 'What?',
        answer: 'UX',
        ...(modes[i] && { source: 'written' as const }),
      }));
      expect(workshopQuestion.safeParse({ ...req(answers), minutesPerWeek: 30 }).success).toBe(true);
      const index = modes.lastIndexOf(false);
      answers[index].source = 'written';
      expect(workshopQuestion.safeParse({ ...req(answers), minutesPerWeek: 30 }).success).toBe(false);
    }
  });
  it('keeps measurements choice-only and accepts short role names', () => {
    const a: DiscoveryRequest['answers'] = [topic, purpose, { ...role, answer: 'HR' }];
    expect(workshopQuestion.safeParse(req(a)).success).toBe(true);
    for (const dimension of ['vision', 'horizon', 'cue', 'experience', 'recovery']) {
      expect(openAt([...a, { dimension }], 3)).toBe(false);
      expect(
        workshopQuestion.safeParse(
          req([...a, { question: 'Which?', answer: 'HR', dimension: dimension as 'cue', source: 'written' }]),
        ).success,
      ).toBe(false);
    }
    for (const answer of ['  ', 'line\nbreak', 'x'.repeat(241)]) {
      expect(workshopQuestion.safeParse(req([...a.slice(0, 2), { ...role, answer }])).success).toBe(false);
    }
  });
});
