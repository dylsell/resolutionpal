import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ create: vi.fn(), configurations: [] as unknown[] }));
vi.mock('openai', () => {
  class APIError extends Error {
    status?: number;
    code?: string;
    type?: string;
    constructor(status?: number, error?: { code?: string; type?: string }) {
      super('Synthetic provider error');
      this.status = status;
      this.code = error?.code;
      this.type = error?.type;
    }
  }
  class OpenAI {
    static APIError = APIError;
    responses = { create: mock.create };
    constructor(configuration: unknown) { mock.configurations.push(configuration); }
  }
  return { default: OpenAI };
});

import OpenAI from 'openai';
import { discoverNextQuestion, makeFollowups, makeNextQuestion, makePlan, makePlanResult, usageCostMicros } from '../lib/server/ai';
import { QuotaStore } from '../lib/server/store';

const intake = { goal: 'PRIVATE_GOAL', motivation: 'PRIVATE_MOTIVATION', success: 'Finish three books', baseline: 'Rarely read', obstacle: 'Phone distraction', minutesPerWeek: 30, startDate: '2026-11-01' };
const input = { intake, followups: [{ id: 'q1', question: 'When?', answer: 'Morning' }, { id: 'q2', question: 'What helps?', answer: 'A reminder' }] };
const plan = {
  resourceBrief: null,
  practiceGuide: [
    { title: 'Turn one more page', detail: 'When a scene draws you in, read one more page before deciding where to stop.' },
    { title: 'Tuck away your phone', detail: 'Put your phone on the charger across the room while you read.' },
  ],
  title: 'A page at a time', resolution: 'Read a little every week', why: 'Make room to learn', successMeasure: 'Three books in 90 days', firstWeek: [{ kind: 'prepare', title: 'Choose', detail: 'Choose one book you already own', minutes: 5 }, { kind: 'prepare', title: 'Prepare', detail: 'Set it next to your chair', minutes: 5 }, { kind: 'practice', title: 'Begin', detail: 'Read a chapter', minutes: 20 }], weeklyRoutine: [{ action: 'Read', frequency: 'Three times a week', minutesPerWeek: 30 }], minimumVersion: 'Read one page', obstaclePlan: 'If the phone distracts me, put it away', milestones: [{ day: 30, title: 'One book', detail: 'Reflect on your progress' }, { day: 60, title: 'Two books', detail: 'Choose what interests you' }, { day: 90, title: 'Three books', detail: 'Celebrate your progress' }], maintenance: { checkIn: 'At the start of each month, count the weeks I read.', adjust: 'Keep the current pace if it fits, or try one short session per week.' }, reflection: 'What made reading easier?', encouragement: 'A little time counts',
};
const { practiceGuide, ...commonPlan } = plan;
const yearlyScope = { scope: 'year', scopeEvidence: null };
const coachedPlan = {
  ...commonPlan,
  yearPath: {
    stages: [
      { throughMonth: 3, title: 'Start reading', detail: 'Finish the book you already own.', check: 'Notice which pages you kept coming back to.' },
      { throughMonth: 6, title: 'Choose what draws you in', detail: 'Start a book by a writer you enjoyed.', check: 'Keep the cue if it still works.' },
      { throughMonth: 9, title: 'Try a different short book', detail: 'Pick a collection if whole novels are hard to fit.', check: 'See whether shorter chapters make it easier to return.' },
      { throughMonth: 12, title: 'Choose what to keep', detail: 'Keep the reading time or move it to another cue.', check: 'Look back at what you finished and enjoyed.' },
    ],
  },
  weeklyRoutine: commonPlan.weeklyRoutine.map(action => ({ ...action, sessionsPerWeek: 3, minutesPerSession: 10 })),
  firstSession: {
    steps: ['Read a page and circle one possible clue.', 'State one reason it might matter before turning the page.'],
    doneWhen: 'I have read five pages and found a clue to watch for.',
    adjustIf: { signal: 'Two character names start to blur together.', change: 'Put one short role next to each name in the margin.' },
  },
};
function withModelRecipe<T extends { firstSession: typeof coachedPlan.firstSession }>(value: T, finishAfterMinutes: number | null = null) {
  return { ...value, firstSession: { ...value.firstSession, finishAfterMinutes } };
}

const success = (value: unknown) => ({ status: 'completed', output_text: JSON.stringify(value), usage: { input_tokens: 100, output_tokens: 100 } });
const stores: QuotaStore[] = [];
function store(dailyMicros = 5_000_000) { const result = new QuotaStore(':memory:', { dailyMicros, monthlyMicros: 15_000_000 }); stores.push(result); return result; }

beforeEach(() => { vi.stubEnv('OPENAI_API_KEY', 'test-only-not-a-real-key'); mock.create.mockReset(); mock.configurations.length = 0; });
afterEach(() => { stores.splice(0).forEach((db) => db.close()); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('adaptive discovery', () => {
  const opening = { question: 'What would you like to make room for?', answer: 'Make something' };
  const taste = {
    dimension: 'enjoyment' as const, decision: 'Find what makes creating feel rewarding.',
    question: 'What would you love to see come out of your first project?',
    options: ['A little mechanism that moves', 'Something useful for my home', 'A handmade gift'],
  };
  const horizon = {
    dimension: 'horizon' as const, decision: 'Choose the scope of the year.',
    question: 'How much making would feel like a good year?',
    options: ['One thing to enjoy when it’s finished', 'A different little mechanism every two months', 'Tinker without a project quota'],
  };
  const project = {
    dimension: 'outcome' as const, decision: 'Choose a first technique and beginner build.',
    question: 'Which mechanism would you enjoy building first?',
    options: ['A cardboard marble run', 'A crank-operated puppet', 'A wheeled robot'],
  };
  const refinement = {
    dimension: 'friction' as const, decision: 'Plan for the most likely interruption.',
    question: 'What usually makes a craft project stall?',
    options: ['Missing supplies', 'Losing the next step', 'An interrupted weekend'],
  };
  const start = { targetEvidence: null, appeal: 'unknown', appealEvidence: null, scopeNeedsChoice: false, starterAccess: 'not_needed', preview: null };
  const chosenTaste = { ...taste, answer: taste.options[0] };
  const chosenScope = { ...horizon, answer: horizon.options[1] };
  const chosenProject = { ...project, answer: project.options[0] };
  const readyState = { ...start, targetEvidence: chosenProject.answer, appeal: 'known', appealEvidence: chosenTaste.answer };
  const preview = {
    direction: 'Build six small mechanisms through the year.',
    firstMove: 'Make a cardboard marble run.',
    reason: 'I get to see a small mechanism move using simple materials.',
    startWith: 'practice',
  };
  const evidence = { directionEvidence: chosenScope.answer, fitEvidence: chosenTaste.answer, lookupTitle: null };

  it('learns taste and horizon before narrowing a broad aim to a first project', async () => {
    mock.create
      .mockResolvedValueOnce(success({ ...start, ...taste }))
      .mockResolvedValueOnce(success({ ...start, ...horizon, appeal: 'known', appealEvidence: chosenTaste.answer, scopeNeedsChoice: true }))
      .mockResolvedValueOnce(success({ ...start, ...project, appeal: 'known', appealEvidence: chosenTaste.answer }));
    const db = store();
    await expect(discoverNextQuestion([opening], db)).resolves.toEqual({ question: taste });
    await expect(discoverNextQuestion([opening, chosenTaste], db)).resolves.toEqual({ question: horizon });
    await expect(discoverNextQuestion([opening, chosenTaste, chosenScope], db)).resolves.toEqual({ question: project });
    expect(mock.create.mock.calls[0][0].text.format.schema.properties.dimension.enum).toEqual(['enjoyment']);
    expect(mock.create.mock.calls[2][0].text.format.schema.properties.dimension.enum).toEqual(['outcome']);
  });

  it('reveals a grounded preview and leaves the next question available for refinement', async () => {
    mock.create.mockResolvedValueOnce(success({ ...readyState, ...refinement, preview: { ...preview, ...evidence } }));
    const answers = [opening, chosenTaste, chosenScope, chosenProject];
    await expect(discoverNextQuestion(answers, store())).resolves.toEqual({ question: refinement, preview });
    expect(JSON.parse(mock.create.mock.calls[0][0].input)).toMatchObject({ mayOfferPreview: true });
  });

  it('keeps a pivotal resource question available and suppresses its premature preview', async () => {
    const resourceQuestion = {
      dimension: 'resources', decision: 'Check which materials they can use.',
      question: 'What materials could you start the marble run with?',
      options: ['I have a box and tape', 'Help me find a kit', 'I can get some scrap cardboard'],
    };
    mock.create.mockResolvedValueOnce(success({
      ...readyState, ...resourceQuestion, starterAccess: 'unknown', preview: { ...preview, ...evidence },
    }));
    await expect(discoverNextQuestion([opening, chosenTaste, chosenScope, chosenProject], store()))
      .resolves.toEqual({ question: resourceQuestion });
  });

  it('preserves a feasible practice-first preview even when the full build needs other supplies', async () => {
    const starter = {
      ...preview, firstMove: 'Cut a cardboard base and test the ramp angle with the marble you already have.',
    };
    const answers = [opening, chosenTaste, chosenScope, chosenProject, {
      question: 'What can you use for the first build?',
      answer: 'I have cardboard and one marble, and need tape to finish.',
      dimension: 'resources' as const,
    }];
    mock.create.mockResolvedValueOnce(success({
      ...readyState, ...refinement, starterAccess: 'need_to_find', preview: { ...starter, ...evidence },
    }));
    await expect(discoverNextQuestion(answers, store())).resolves.toEqual({ question: refinement, preview: starter });
  });

  it('omits preview evidence that is unsupported or arrives before four answers', async () => {
    mock.create
      .mockResolvedValueOnce(success({ ...readyState, ...refinement, preview: { ...preview, ...evidence } }))
      .mockResolvedValueOnce(success({ ...readyState, ...refinement, preview: { ...preview, ...evidence, fitEvidence: 'They already own every part.' } }));
    const db = store();
    await expect(discoverNextQuestion([chosenTaste, chosenScope, chosenProject], db)).resolves.toEqual({ question: refinement });
    expect(JSON.parse(mock.create.mock.calls[0][0].input)).toMatchObject({ mayOfferPreview: false });
    await expect(discoverNextQuestion([opening, chosenTaste, chosenScope, chosenProject], db)).resolves.toEqual({ question: refinement });
  });

  it.each([
    { access: 'need_to_find', startWith: 'lookup', title: 'All Systems Red by Martha Wells', carried: true },
    { access: 'available', startWith: 'lookup', title: 'All Systems Red by Martha Wells', carried: false },
    { access: 'need_to_find', startWith: 'practice', title: 'All Systems Red by Martha Wells', carried: false },
    { access: 'need_to_find', startWith: 'lookup', title: 'The Long Way to a Small, Angry Planet', carried: false },
    { access: 'need_to_find', startWith: 'lookup', title: 'https://example.com', carried: false },
  ])('carries a named resource only for a needed lookup ($access, $startWith, $title)', async ({ access, startWith, title, carried }) => {
    const answers = [
      { question: opening.question, answer: 'Read or learn' },
      { question: 'What pulls you into a story?', answer: 'Wry science fiction', dimension: 'enjoyment' as const },
      { question: 'What would you like to keep up?', answer: 'An easy evening reading habit', dimension: 'horizon' as const },
      { question: 'What sounds good to try?', answer: 'A quick science fiction novella', dimension: 'outcome' as const },
    ];
    const question = {
      dimension: 'cue', decision: 'Choose a time to try the first pages.', question: 'When could you try the first few pages?',
      options: ['After dinner', 'Before bed', 'On a lunch break'],
    };
    const readingPreview = {
      direction: 'Build an easy evening reading habit.',
      firstMove: 'Sample “All Systems Red” by Martha Wells.',
      reason: 'A short story with a wry narrator suits your taste.',
      startWith,
    };
    mock.create.mockResolvedValueOnce(success({
      ...start, ...question, targetEvidence: answers[3].answer, appeal: 'known', appealEvidence: answers[1].answer,
      starterAccess: access,
      preview: { ...readingPreview, directionEvidence: answers[2].answer, fitEvidence: answers[1].answer, lookupTitle: title },
    }));
    await expect(discoverNextQuestion(answers, store())).resolves.toEqual({
      question, preview: { ...readingPreview, ...(carried && { lookupTitle: title }) },
    });
  });
});

describe('adaptive interview', () => {
  const opening = { question: 'What would you like to make room for?', answer: 'Learning something' };
  const focus = { question: 'What would you like to learn?', answer: 'Practise basic German' };
  const writtenFocus = {
    ...focus,
    dimension: 'outcome' as const,
    decision: 'Pick the kind of language practice they want to use.',
    answer: 'I want to order coffee in German before my trip, especially asking which pastries are available and whether they contain nuts.',
    source: 'written' as const,
  };
  const next = { question: 'Where are you starting with a new language?', options: ['Brand new', 'I know a few phrases', 'I want to pick it back up'] };
  const modelNext = { ...next, dimension: 'experience' as const, decision: 'Choose a first practice exercise at the right experience level.' };
  const grounded = { targetEvidence: 'German', appeal: 'not_relevant', appealEvidence: null, scopeNeedsChoice: false, starterAccess: 'not_needed' };
  const modelOutput = { ...grounded, ...modelNext };

  it('carries the full transcript and decision notes through to the next round', async () => {
    mock.create.mockResolvedValueOnce(success(modelOutput));
    const answers = [opening, writtenFocus];
    await expect(makeNextQuestion(answers, store())).resolves.toEqual(modelNext);
    expect(mock.create).toHaveBeenCalledTimes(1);
    const request = mock.create.mock.calls[0][0];
    expect(JSON.parse(request.input)).toEqual({ answers, latestChoice: writtenFocus.answer, remainingQuestions: 8 });
    expect(request.text.format.name).toBe('next_question');
    expect(request.store).toBe(false);
  });

  it('excludes a previously settled practical question and leaves other choices adaptive', async () => {
    const effort = { ...writtenFocus, dimension: 'method' as const };
    mock.create.mockResolvedValueOnce(success(modelOutput));
    await expect(makeNextQuestion([opening, effort], store())).resolves.toEqual(modelNext);
    expect(mock.create.mock.calls[0][0].text.format.schema.properties.dimension.enum).not.toContain('method');
  });

  it('recovers a missing outcome even when a method answer used the outcome slot', async () => {
    const opening = { question: 'What would you like to make room for?', answer: 'Make something' };
    const method = { question: 'How do you want to start?', answer: 'A beginner kit', dimension: 'outcome' as const };
    const project = {
      dimension: 'outcome', question: 'What would be fun to put together?',
      options: ['A little reading nook', 'A wind-up model', 'A small wooden lamp'],
      decision: 'Identify the object the project will make.',
    };
    const unresolved = { targetEvidence: null, appeal: 'unknown', appealEvidence: null, scopeNeedsChoice: false, starterAccess: 'not_needed' };
    mock.create.mockResolvedValueOnce(success({ ...modelOutput, ...unresolved })).mockResolvedValueOnce(success({ ...project, ...unresolved }));
    await expect(makeNextQuestion([opening, method], store())).resolves.toEqual(project);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Use outcome for an unspecified activity');
  });

  it('requires an enjoyment question before logistics when taste would change the specific project', async () => {
    const opening = { question: 'What would you like to make room for?', answer: 'Make something' };
    const answer = { question: 'What would be fun to put together?', answer: 'A little reading nook', dimension: 'outcome' as const };
    const taste = {
      dimension: 'enjoyment', question: 'What kind of reading nook would you enjoy building?',
      options: ['A mossy forest hideaway', 'A warm bookshop', 'A space station library'],
      decision: 'Choose a subject and mood to narrow the project.',
    };
    const needTaste = { targetEvidence: 'reading nook', appeal: 'unknown', appealEvidence: null, scopeNeedsChoice: false, starterAccess: 'not_needed' };
    mock.create.mockResolvedValueOnce(success({ ...modelOutput, ...needTaste })).mockResolvedValueOnce(success({ ...taste, ...needTaste }));
    await expect(makeNextQuestion([opening, answer], store())).resolves.toEqual(taste);
  });

  it('asks about starter access once the outcome and taste are clear', async () => {
    const answers = [
      opening,
      { question: 'What would you like to build?', answer: 'A miniature library from a kit', dimension: 'outcome' as const },
      { question: 'What style?', answer: 'A dark, wood-panelled library', dimension: 'enjoyment' as const },
    ];
    const starter = {
      dimension: 'resources', decision: 'Confirm how to obtain starter supplies.',
      question: 'Where are you with the kit?',
      options: ['I already have one', 'Help me choose and buy one', 'I can borrow one'],
    };
    const state = { targetEvidence: 'A miniature library', appeal: 'known', appealEvidence: 'dark, wood-panelled library', scopeNeedsChoice: false, starterAccess: 'unknown' };
    mock.create.mockResolvedValueOnce(success({ ...modelOutput, ...state })).mockResolvedValueOnce(success({ ...starter, ...state }));
    await expect(makeNextQuestion(answers, store())).resolves.toEqual(starter);
  });

  it('separates the first project from the length and rhythm of the resolution', async () => {
    const answers = [
      { question: 'What would you like to make room for?', answer: 'Make something' },
      { question: 'What would you like to make first?', answer: 'A tiny wheeled robot', dimension: 'outcome' as const },
      { question: 'What appeals to you?', answer: 'Making it move with a simple mechanism', dimension: 'enjoyment' as const },
    ];
    const state = {
      targetEvidence: 'A tiny wheeled robot', appeal: 'known', appealEvidence: 'a simple mechanism',
      scopeNeedsChoice: true, starterAccess: 'unknown',
    };
    const horizon = {
      dimension: 'horizon', decision: 'Learn whether this is one project or the start of a series.',
      question: 'How much would you like to make this year?',
      options: ['Finish this one robot', 'Build something every two months', 'Keep tinkering each week'],
    };
    mock.create.mockResolvedValueOnce(success({ ...modelOutput, ...state })).mockResolvedValueOnce(success({ ...horizon, ...state }));
    await expect(makeNextQuestion(answers, store())).resolves.toEqual(horizon);
  });

  it('requires quoted evidence to come from a selected answer', async () => {
    mock.create.mockResolvedValueOnce(success({ ...modelOutput, targetEvidence: 'Portuguese' })).mockResolvedValueOnce(success(modelOutput));
    await expect(makeNextQuestion([opening, writtenFocus], store())).resolves.toEqual(modelNext);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Quote evidence only from the answers');
  });

  it.each([
    { ...modelNext, question: 'WHAT WOULD YOU LIKE TO LEARN?' },
    { ...modelNext, options: ['Brand new', 'BRAND NEW!', 'Picking it back up'] },
  ])('rejects unusable questions or duplicate choices', async (invalid) => {
    mock.create.mockResolvedValueOnce(success({ ...grounded, ...invalid }));
    await expect(makeNextQuestion([opening, focus], store())).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ...modelNext, question: 'Which language would you' },
    { ...modelNext, options: [next.options[0], next.options[1], 'One heavier piece of equipment, like adjustable dumbbells or a kettlebel'] },
  ])('repairs a possibly cut-off question or answer before returning it', async (invalid) => {
    mock.create.mockResolvedValueOnce(success({ ...grounded, ...invalid })).mockResolvedValueOnce(success(modelOutput));
    await expect(makeNextQuestion([opening, focus], store())).resolves.toEqual(modelNext);
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('last response was cut off');
  });

  it('plans from the complete quiz transcript with written answers intact and validates its chosen time budget', async () => {
    const answers = [
      opening,
      writtenFocus,
      { question: next.question, answer: next.options[0] },
      { question: 'What would you like to be able to do?', answer: 'Have a short conversation' },
      { question: 'What makes regular practice difficult?', answer: 'Unpredictable evenings' },
      { question: 'What would fit a changing schedule?', answer: 'I can practice while I wait for the kettle to boil.', source: 'written' as const },
      { question: 'What practice would you look forward to?', answer: 'Listen to dialogue and repeat it aloud' },
      { question: 'When do you usually have a gap?', answer: 'On my lunch break' },
      { question: 'What counts as progress?', answer: 'I can order a latte and ask about almonds without notes.', source: 'written' as const },
      { question: 'What would still fit on a busy day?', answer: 'Say one line out loud' },
    ];
    const quiz = { answers, minutesPerWeek: 20, startDate: '2026-11-19' };
    const valid = {
      ...plan,
      firstWeek: plan.firstWeek.map(action => ({ ...action, minutes: 5 })),
      weeklyRoutine: plan.weeklyRoutine.map(action => ({ ...action, minutesPerWeek: 20 })),
    };
    mock.create.mockResolvedValueOnce(success(plan)).mockResolvedValueOnce(success(valid));
    await expect(makePlan(quiz, store())).resolves.toEqual(valid);
    expect(JSON.parse(mock.create.mock.calls[0][0].input)).toEqual(quiz);
    expect(mock.create.mock.calls[1][0].instructions).toContain('firstWeek exceeded 20 minutes');
  });
});

describe('bounded model generation', () => {
  it.each(['wrong kind', 'duplicate titles', 'missing project'])('repairs an annual collection with %s', async (flaw) => {
    const goal = { kind: 'total' as const, unit: 'different novellas', count: 4, minutesPerUnit: 150 };
    const vision = { kind: 'series' as const, title: 'A shelf of short mysteries', prerequisite: 'resources' as const };
    const quiz = { answers: [
      { question: 'What kind of books?', answer: 'Short mysteries' },
      { question: 'Your year?', answer: vision.title, dimension: 'vision' as const },
      { question: 'How many?', answer: '4 different novellas in 12 months', dimension: 'horizon' as const },
    ], minutesPerWeek: 30, startDate: '2027-01-01' };
    const { milestones: _milestones, maintenance: _maintenance, ...base } = coachedPlan;
    const stages = base.yearPath.stages.map((stage,i) => ({
      ...stage, title: ['The lost locket','Winter in Maine','Boat on the lake','The old lighthouse'][i],
      nextAttempt: 'Read the next scene.', adjustment: 'Try a short story.',
    }));
    const make = (kind:string, list:typeof stages) => success({
      ...yearlyScope, yearKind:kind, clarification:null, resourceEvidence:null, starterAccess:'not_needed',
      plan:withModelRecipe({ ...base, resolution:'I’ll finish four short mystery novellas.', yearPath:{stages:list.map(({throughMonth, ...stage}) => stage)} }),
    });
    mock.create.mockResolvedValueOnce(flaw==='wrong kind' ? make('practice',stages)
      : make('project_series',flaw==='missing project' ? stages.slice(1) : stages.map(s=>({...s,title:'The lost locket'}))))
      .mockResolvedValueOnce(make('project_series',stages));
    const result = await makePlanResult(quiz,store(),undefined,{adaptive:true, workshop:true, goal, vision});
    expect(result).toMatchObject({plan:{goal,yearPath:{stages}}});
    expect(JSON.parse(mock.create.mock.calls[0][0].input).vision).toEqual(vision);
    expect(mock.create.mock.calls[1][0].instructions).toContain('one distinctly named project per unit');
  });

  it.each(['practice', 'milestone', 'series'] as const)('locks the %s roadmap to the selected goal and supplies its calendar', async (kind) => {
    const goal = kind === 'practice'
      ? { kind: 'weeks' as const, activity: 'Read', minutes: 10, sessions: 3, count: 42 }
      : { kind: 'total' as const, unit: 'mysteries', count: 3, minutesPerUnit: 150 };
    const vision = { kind, title: 'Read mysteries after dinner', prerequisite: 'resources' as const };
    const quiz = {
      answers: [{ question: 'What would you like to do?', answer: vision.title }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const { milestones, maintenance, ...base } = coachedPlan;
    const months = kind === 'series' ? [4, 8, 12] : [3, 6, 9, 12];
    const yearKind = kind === 'series' ? 'project_series' : kind;
    const stages = base.yearPath.stages.slice(0, months.length).map(({ throughMonth, ...stage }) => ({
      ...stage, nextAttempt: 'Read the next scene.', adjustment: 'Try a short story.',
    }));
    const envelope = {
      ...yearlyScope, yearKind, clarification: null, resourceEvidence: null, starterAccess: 'not_needed',
      plan: withModelRecipe({ ...base, yearPath: { stages } }),
    };
    mock.create.mockResolvedValueOnce(success(envelope));
    const result = await makePlanResult(quiz, store(), undefined, { adaptive: true, workshop: true, goal, vision });
    const expected = stages.map((stage, i) => ({ ...stage, throughMonth: months[i] }));
    expect(result).toMatchObject({ plan: { goal, yearPath: { stages: expected } } });
    expect(mock.create).toHaveBeenCalledTimes(1);
    const properties = mock.create.mock.calls[0][0].text.format.schema.properties;
    expect(properties.yearKind.const).toEqual(yearKind);
    const format = properties.plan.properties.yearPath.properties.stages;
    expect(format.minItems).toBe(months.length);
    expect(format.maxItems).toBe(months.length);
    expect(format.items.properties).not.toHaveProperty('throughMonth');
  });

  it('repairs a generic skill plan even when its numbers are correct', async () => {
    const focus = {kind:'work_skill' as const, subject:'Excel formulas', role:'teacher', application:'quiz results', reason:'give faster feedback'};
    const goal = {kind:'total' as const,count:12,unit:'quiz reports',minutesPerUnit:30};
    const quiz = {answers:[{question:'Why?',answer:'I’m a teacher using Excel formulas for quiz results to give faster feedback.'}],minutesPerWeek:30,startDate:'2027-01-01'};
    const { milestones: _milestones, maintenance: _maintenance, ...base } = coachedPlan;
    const stages = base.yearPath.stages.map(stage => ({
      ...stage, nextAttempt:'Analyze a new set of answers.', adjustment:'Just compare two questions.',
    }));
    const plan = withModelRecipe({...base, yearPath:{stages}, resolution:'I will finish 12 practical skill projects.'});
    const envelope = {...yearlyScope,yearKind:'milestone',clarification:null,resourceEvidence:null,starterAccess:'not_needed'};
    const improved = {...plan, resolution:'I’ll use Excel formulas to analyze 12 sets of quiz results this year.',why:'As a teacher, you want to give faster feedback.',
      firstWeek:[{kind:'practice',title:'Analyze sample quiz results',detail:'Calculate the percentage for two questions.',minutes:15}]};
    mock.create.mockResolvedValueOnce(success({...envelope,plan})).mockResolvedValueOnce(success({...envelope,plan:improved}));
    const result = await makePlanResult(quiz,store(),undefined,{adaptive:true,workshop:true,focus,goal});
    expect(result).toMatchObject({plan:{resolution:improved.resolution}});
    expect(JSON.parse(mock.create.mock.calls[0][0].input).focus).toEqual(focus);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Name the exact skill');
  });

  it('repairs a routine that quietly changes the chosen weekly commitment', async () => {
    const goal = { kind: 'weeks' as const, activity: 'Read', minutes: 10, sessions: 3, count: 42 };
    const quiz = { answers: [
      { question: 'What do you enjoy?', answer: 'Short mysteries' },
      { question: 'How far?', answer: 'Read · 10 min, 3 days/week for 42 weeks', dimension: 'horizon' as const },
    ], minutesPerWeek: 30, startDate: '2027-01-01' };
    const { milestones: _milestones, maintenance: _maintenance, ...base } = coachedPlan;
    const stages = base.yearPath.stages.map(stage => ({
      ...stage, nextAttempt: 'Read the next scene.', adjustment: 'Try a short story.',
    }));
    const envelope = {
      ...yearlyScope, yearKind: 'practice', clarification: null, resourceEvidence: null, starterAccess: 'not_needed',
      plan: withModelRecipe({ ...base, resolution: 'I’ll read 10 minutes on 3 days for 42 weeks.', yearPath: { stages } }),
    };
    const wrong = { ...envelope.plan, weeklyRoutine: [{ ...base.weeklyRoutine[0], sessionsPerWeek: 1 }] };
    mock.create.mockResolvedValueOnce(success({ ...envelope, plan: wrong })).mockResolvedValueOnce(success(envelope));
    const result = await makePlanResult(quiz, store(), undefined, { adaptive: true, workshop: true, goal });
    expect(result).toMatchObject({ plan: { goal, weeklyRoutine: [{ minutesPerWeek: 30 }] } });
    expect(JSON.parse(mock.create.mock.calls[0][0].input).goal).toEqual(goal);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Follow the supplied goal exactly');
  });

  it('keeps a monthly practice distinct from a monthly project quota and treats the preview first action as guidance', async () => {
    const quiz = {
      answers: [
        { question: 'What would you like to make time for?', answer: 'Read or learn' },
        { question: 'What kind of story works for you?', answer: 'A mystery with a small cast' },
        { question: 'How should this fit your year?', answer: 'Read for pleasure monthly', dimension: 'horizon' as const },
        { question: 'What can you start with?', answer: 'A mystery already on my shelf' },
      ],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const preview = {
      direction: 'Read a mystery for pleasure each month',
      firstMove: 'Try the mystery already on your shelf.',
      reason: 'A small cast makes it easier to return after a break.',
      startWith: 'practice' as const,
    };
    const { milestones: _milestones, maintenance: _maintenance, ...activePlan } = coachedPlan;
    const yearPath = {
      stages: [
        { throughMonth: 6, title: 'Return to the mystery', detail: 'Keep the same monthly cue.', check: 'Do you want to open it again?', nextAttempt: 'Read the next scene where a clue appears.', adjustment: 'Try a shorter mystery with one narrator.' },
        { throughMonth: 12, title: 'Keep it enjoyable', detail: 'Keep the time that felt natural.', check: 'Which stories did you most want to return to?', nextAttempt: 'Try a different mystery from the same author.', adjustment: 'Try a short story in the same series.' },
      ],
    };
    const envelope = {
      ...yearlyScope, yearKind: 'practice', clarification: null, resourceEvidence: null, starterAccess: 'not_needed',
      plan: withModelRecipe({ ...activePlan, yearPath }),
    };
    mock.create.mockResolvedValueOnce(success(envelope));
    const result = await makePlanResult(quiz, store(), undefined, { adaptive: true, preview });
    expect(result).toMatchObject({ plan: { yearPath, milestones: [], firstWeek: activePlan.firstWeek } });
    expect(JSON.parse(mock.create.mock.calls[0][0].input).acceptedPreview).toEqual(preview);
    expect(mock.create).toHaveBeenCalledTimes(1);
  });

  it('keeps the named resource in an accepted preview through acquisition and lookup', async () => {
    const quiz = {
      answers: [
        { question: 'What would you like to make time for?', answer: 'Read or learn' },
        { question: 'What kind of story do you enjoy?', answer: 'Short, funny sci-fi' },
        { question: 'How often do you want to read?', answer: 'Twice a week' },
        { question: 'What do you want to start with?', answer: 'Help me find a short ebook' },
      ],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const preview = {
      direction: 'Read some short sci-fi after dinner',
      firstMove: 'Read a sample of All Systems Red.',
      reason: 'A fast, dry opening fits what you enjoy.',
      lookupTitle: 'All Systems Red',
    };
    const { milestones: _milestones, maintenance: _maintenance, ...activePlan } = coachedPlan;
    const yearPath = {
      stages: coachedPlan.yearPath.stages.map(stage => ({
        ...stage, nextAttempt: 'Read the next scene after dinner.', adjustment: 'Try a short story with the same kind of humor.',
      })),
    };
    const acquire = { kind: 'acquire', title: 'Sample an ebook', detail: 'Look for an ebook sample or library preview.', minutes: 5 };
    const resourceBrief = {
      title: 'Find a free sample', purpose: 'Try the first pages to see if the voice fits.',
      query: 'ebook library first pages sample', scope: 'anywhere', actionIndex: 0,
    };
    const envelope = { ...yearlyScope, yearKind: 'practice', clarification: null, resourceEvidence: null, starterAccess: 'need_to_find' };
    mock.create.mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe({
      ...activePlan, yearPath, firstWeek: [acquire, coachedPlan.firstWeek[2]], resourceBrief,
    }) }));

    const result = await makePlanResult(quiz, store(), undefined, { adaptive: true, preview });
    expect(result).toMatchObject({ plan: { resourceBrief: { query: 'All Systems Red ebook library first pages sample' } } });
    expect('plan' in result && result.plan.firstWeek[0].title).toBe('Find All Systems Red');
    expect(mock.create).toHaveBeenCalledTimes(1);
  });

  it('preserves a domain-neutral lookup for an essential resource', async () => {
    const projectPlan = {
      ...plan,
      firstWeek: [{ kind: 'acquire', title: 'Find a cable kit', detail: 'Look for connectors that fit your board.', minutes: 5 }, plan.firstWeek[2]],
      resourceBrief: {
        actionIndex: 0,
        title: 'Find a solder-free patch cable kit',
        purpose: 'Make the first pedalboard build without buying a soldering iron.',
        query: 'beginner solder free patch cable kit',
        scope: 'anywhere',
      },
    };
    mock.create.mockResolvedValueOnce(success(projectPlan));

    await expect(makePlan(input, store())).resolves.toEqual(projectPlan);
  });

  it('returns a clarification without a plan and uses the submitted choice on the next attempt', async () => {
    const db = store();
    const quiz = {
      answers: [
        { question: 'What area interests you?', answer: 'Make something' },
        { question: 'How do you want to start?', answer: 'Try a beginner template' },
      ],
      minutesPerWeek: 30,
      startDate: '2027-01-01',
    };
    const clarification = {
      question: 'What would you like to make first?',
      options: ['A set of illustrated postcards', 'A short photo zine', 'A decorated tote bag'],
    };
    mock.create.mockResolvedValueOnce(success({ ...yearlyScope, clarification, plan: null, starterAccess: 'not_needed', resourceEvidence: null }));
    await expect(makePlanResult(quiz, db)).resolves.toEqual({ clarification });
    expect(mock.create).toHaveBeenCalledTimes(1);

    const chosen = { question: clarification.question, answer: clarification.options[0] };
    const postCardPlan = {
      ...coachedPlan,
      title: 'Illustrated postcards',
      firstWeek: [{ kind: 'practice', title: 'Illustrate one postcard', detail: 'Draw one object on a postcard.', minutes: 12 }],
      firstSession: {
        steps: ['Trace a rectangle on a scrap of card.', 'Draw one kitchen object using its biggest shape first.'],
        doneWhen: 'There is a complete outline with one detail on the card.',
        adjustIf: { signal: 'The outline keeps running past the edge.', change: 'Block out the shape with a smaller rectangle and start inside it.' },
      },
    };
    mock.create.mockResolvedValueOnce(success({ ...yearlyScope, plan: withModelRecipe(postCardPlan), clarification: null, starterAccess: 'not_needed', resourceEvidence: null }));
    await expect(makePlanResult(quiz, db, chosen)).resolves.toEqual({ plan: postCardPlan });
    expect(JSON.parse(mock.create.mock.calls[1][0].input)).toMatchObject({ clarification: chosen });
    expect(mock.create).toHaveBeenCalledTimes(2);
  });

  it('requires a usable lookup when the plan audit says the necessary starter resource is missing', async () => {
    const quiz = {
      answers: [{ question: 'What do you want to do?', answer: 'Make a miniature library from a kit' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const acquisition = { kind: 'acquire', title: 'Find a tiny library kit', detail: 'Choose one with glue and instructions.', minutes: 5 };
    const resourceBrief = {
      actionIndex: 0, title: 'Complete beginner kit for a tiny library', purpose: 'Look for a kit that includes glue and instructions.',
      query: 'buy beginner miniature library kit includes glue', scope: 'anywhere',
    };
    const validPlan = {
      ...coachedPlan,
      firstWeek: [acquisition, { kind: 'practice', title: 'Dry-fit the first shelf', detail: 'Build the first shelf from the kit.', minutes: 20 }],
      firstSession: {
        steps: ['Lay the side panels flat and match their slots.', 'Slide the lowest shelf into both slots before adding adhesive.'],
        doneWhen: 'The first shelf sits level between the two panels.',
        adjustIf: { signal: 'One shelf tab stops short of its slot.', change: 'Flip the shelf over and check for adhesive or scrap in the slot.' },
      },
      resourceBrief,
    };
    const audit = { ...yearlyScope, starterAccess: 'need_to_find', resourceEvidence: null, clarification: null };
    mock.create.mockResolvedValueOnce(success({ ...audit, plan: withModelRecipe(coachedPlan) })).mockResolvedValueOnce(success({ ...audit, plan: withModelRecipe(validPlan) }));
    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: validPlan });
    expect(mock.create.mock.calls[1][0].instructions).toContain('matching resourceBrief');
  });

  it('accepts a confirmed inventory whose quote adds an ownership prefix', async () => {
    const quiz = {
      answers: [{ question: 'What supplies do you already own?', answer: 'Scrap card and washable paint' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const envelope = { ...yearlyScope, starterAccess: 'available', clarification: null, plan: withModelRecipe(coachedPlan) };
    mock.create
      .mockResolvedValueOnce(success({ ...envelope, resourceEvidence: 'I have poster board and a hot glue gun' }))
      .mockResolvedValueOnce(success({ ...envelope, resourceEvidence: 'I have scrap card and washable paint' }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: coachedPlan });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('exact, contiguous phrase');
  });

  it.each([
    ['too few instructions', [coachedPlan.firstSession.steps[0]]],
    ['duplicate instructions', ['Read a page and circle one possible clue!', 'read a page and circle one possible clue.']],
  ])('repairs first sessions with %s using a bounded retry', async (_description, steps) => {
    const quiz = {
      answers: [{ question: 'What do you want to read?', answer: 'A mystery already on my shelf' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const envelope = { ...yearlyScope, starterAccess: 'not_needed', resourceEvidence: null, clarification: null };
    mock.create
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe({ ...coachedPlan, firstSession: { ...coachedPlan.firstSession, steps } }) }))
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe(coachedPlan) }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: coachedPlan });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('distinct, short firstSession steps');
  });

  it('uses the actual routine dose when a generated total disagrees', async () => {
    const quiz = {
      answers: [{ question: 'What do you want to read?', answer: 'A mystery already on my shelf' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const routine = coachedPlan.weeklyRoutine[0];
    const envelope = { ...yearlyScope, starterAccess: 'not_needed', resourceEvidence: null, clarification: null };
    mock.create
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe({
        ...coachedPlan, weeklyRoutine: [{ ...routine, minutesPerWeek: 20, minutesPerSession: 15 }],
      }) }))
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe({
        ...coachedPlan, weeklyRoutine: [{ ...routine, minutesPerWeek: 20 }],
      }) }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: coachedPlan });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('weeklyRoutine exceeded 30 minutes');
  });

  it('keeps a duration-only finish free of extra requirements and checks it against the practice time', async () => {
    const quiz = {
      answers: [{ question: 'What counts as practice?', answer: 'Exactly ten minutes of reading, even without a note.' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const readingPlan = { ...coachedPlan, firstWeek: [{ ...coachedPlan.firstWeek[2], minutes: 10 }] };
    const envelope = { ...yearlyScope, starterAccess: 'not_needed', resourceEvidence: null, clarification: null };
    mock.create
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe(readingPlan, 11) }))
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe(readingPlan, 10) }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({
      plan: {
        ...readingPlan,
        firstSession: { ...readingPlan.firstSession, doneWhen: 'You’ve spent 10 minutes doing the activity.' },
      },
    });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('time-based finish cannot exceed');
  });

  it('keeps a first project choice separate from an explicitly chosen annual series', async () => {
    const quiz = {
      answers: [
        { question: 'What would you like to make?', answer: 'A year of small builds' },
        { question: 'What would you make first?', answer: 'A tiny wheeled robot' },
        { question: 'What pace would feel meaningful?', answer: 'One finished build every two months' },
      ],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const projectTitles = [
      'A tiny wheeled robot', 'A marker-drawing attachment', 'A cardboard gear train',
      'A small ramp and test course', 'A marble counter', 'Revisit the favorite build',
    ];
    const annualPlan = {
      ...coachedPlan,
      title: 'A year of small builds',
      yearPath: { stages: projectTitles.map((title, index) => ({
        throughMonth: 2 * (index + 1), title,
        detail: 'Try one small variation before using more supplies.',
        check: 'See whether the build works twice with the materials already available.',
      })) },
    };
    const envelope = { starterAccess: 'not_needed', resourceEvidence: null, clarification: null };
    mock.create
      .mockResolvedValueOnce(success({
        ...envelope, scope: 'one_off', scopeEvidence: 'A tiny wheeled robot',
        plan: withModelRecipe({ ...annualPlan, yearPath: null }),
      }))
      .mockResolvedValueOnce(success({ ...envelope, ...yearlyScope, plan: withModelRecipe(annualPlan) }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: annualPlan });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Keep the annual aim distinct from the first practice');
  });

  it.each([
    {
      question: 'What would you like to do?', answer: 'Finish my library book once, then stop',
      evidence: 'once, then stop', source: 'written' as const,
    },
    {
      question: 'How far do you want to take the project?', answer: 'Finish this one project and stop',
      evidence: 'Finish this one project and stop', dimension: 'horizon' as const,
    },
  ])('accepts a finite plan with an explicit boundary in a selected answer', async ({ evidence, ...turn }) => {
    const quiz = { answers: [turn], minutesPerWeek: 30, startDate: '2027-01-01' };
    const finitePlan = { ...coachedPlan, yearPath: null };
    mock.create.mockResolvedValueOnce(success({
      scope: 'one_off', scopeEvidence: evidence, starterAccess: 'not_needed', resourceEvidence: null,
      clarification: null, plan: withModelRecipe(finitePlan),
    }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: finitePlan });
    expect(mock.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    [3, 9, 6, 12],
    [3, 6, 9, 11],
  ])('repairs a year path with invalid stage months %s, %s, %s, %s', async (...months) => {
    const quiz = {
      answers: [{ question: 'What do you want to do?', answer: 'Read mysteries this year' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const badYearPath = {
      stages: coachedPlan.yearPath.stages.map((stage, index) => ({ ...stage, throughMonth: months[index] })),
    };
    const envelope = { ...yearlyScope, starterAccess: 'not_needed', resourceEvidence: null, clarification: null };
    mock.create
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe({ ...coachedPlan, yearPath: badYearPath }) }))
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe(coachedPlan) }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: coachedPlan });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Month 12 last');
  });

  it('repairs a valid roadmap that misses the selected project cadence', async () => {
    const quiz = {
      answers: [
        { question: 'What would you make first?', answer: 'A tiny wheeled robot' },
        { question: 'How often would you like to finish a project?', answer: 'One project every two months', dimension: 'horizon' as const },
      ],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const titles = ['Wheeled robot', 'Crank puppet', 'Marble gate', 'Wind-up fan', 'Cam sculpture', 'Sorting machine'];
    const plan = {
      ...coachedPlan,
      yearPath: { stages: titles.map((title, index) => ({
        throughMonth: 2 * (index + 1), title, detail: 'Use materials left from the earlier prototypes.',
        check: 'Keep the simplest design that works twice.',
      })) },
    };
    const envelope = { ...yearlyScope, starterAccess: 'not_needed', resourceEvidence: null, clarification: null };
    mock.create
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe(coachedPlan) }))
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe(plan) }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('2, 4, 6, 8, 10, 12');
  });

  it('disables provider storage and SDK retries, validates output, and records actual known usage', async () => {
    const db = store(); mock.create.mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, db)).resolves.toEqual(plan);
    expect(mock.configurations[0]).toMatchObject({ maxRetries: 0, timeout: 25_000 });
    expect(mock.create.mock.calls[0][0]).toMatchObject({ store: false, max_output_tokens: 3000, reasoning: { effort: 'low' } });
    expect(db.db.prepare('SELECT amount_micros,reconciled FROM reservations').get()).toEqual({ amount_micros: usageCostMicros(100, 100), reconciled: 1 });
  });

  it('reserves a retry separately and retains the unknown first attempt charge', async () => {
    const db = store();
    mock.create.mockRejectedValueOnce(new Error('Timeout with unknown provider usage')).mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, db)).resolves.toEqual(plan);
    const rows = db.db.prepare('SELECT amount_micros,reconciled FROM reservations ORDER BY rowid').all() as { amount_micros: number; reconciled: number }[];
    expect(rows).toHaveLength(2); expect(rows[0].reconciled).toBe(0); expect(rows[0].amount_micros).toBeGreaterThan(usageCostMicros(100, 100)); expect(rows[1].reconciled).toBe(1);
  });

  it.each([
    { code: 'credit_balance_exhausted', type: 'insufficient_quota' },
    { code: 'insufficient_quota' },
    { type: 'insufficient_quota' },
  ])('releases only explicit billing-rejected usage and skips retry: %j', async (details) => {
    const db = store();
    mock.create.mockRejectedValue(new OpenAI.APIError(429, details, 'Synthetic billing rejection', new Headers()));
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(1);
    expect(db.db.prepare('SELECT amount_micros,reconciled,input_tokens,output_tokens FROM reservations').all()).toEqual([{ amount_micros: 0, reconciled: 1, input_tokens: 0, output_tokens: 0 }]);
    expect(db.db.prepare("SELECT count FROM events WHERE event='ai_plan_billing_quota'").get()).toEqual({ count: 1 });
  });

  it('keeps follow-up fallback available on an explicit billing rejection without charging an unused reservation', async () => {
    const db = store();
    mock.create.mockRejectedValue(new OpenAI.APIError(429, { code: 'credit_balance_exhausted', type: 'insufficient_quota' }, 'Synthetic billing rejection', new Headers()));
    await expect(makeFollowups(intake, db)).resolves.toMatchObject({ fallback: true });
    expect(mock.create).toHaveBeenCalledTimes(1);
    expect(db.db.prepare('SELECT amount_micros,reconciled FROM reservations').get()).toEqual({ amount_micros: 0, reconciled: 1 });
  });

  it.each([{ code: 'rate_limit_exceeded' }, {}])('stops fast on other 429 responses while holding unknown usage: %j', async (details) => {
    const db = store();
    mock.create.mockRejectedValue(new OpenAI.APIError(429, details, 'Synthetic rate limit', new Headers()));
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(1);
    const row = db.db.prepare('SELECT amount_micros,reconciled FROM reservations').get() as { amount_micros: number; reconciled: number };
    expect(row.reconciled).toBe(0); expect(row.amount_micros).toBeGreaterThan(0);
    expect(db.db.prepare("SELECT count FROM events WHERE event='ai_plan_billing_quota'").get()).toBeUndefined();
  });

  it('does not release a non-429 failure merely because a billing-like code is present', async () => {
    const db = store();
    mock.create.mockRejectedValueOnce(new OpenAI.APIError(500, { code: 'insufficient_quota' }, 'Synthetic ambiguous server failure', new Headers())).mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, db)).resolves.toEqual(plan);
    const rows = db.db.prepare('SELECT amount_micros,reconciled FROM reservations ORDER BY rowid').all() as { amount_micros: number; reconciled: number }[];
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(rows).toHaveLength(2); expect(rows[0].reconciled).toBe(0); expect(rows[0].amount_micros).toBeGreaterThan(0); expect(rows[1].reconciled).toBe(1);
  });

  it('never returns an invented final plan when attempts fail', async () => {
    const db = store(); mock.create.mockRejectedValue(new Error('Provider outage'));
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(db.db.prepare('SELECT COUNT(*) AS count FROM reservations WHERE reconciled=0').get()).toEqual({ count: 2 });
    expect(db.db.prepare("SELECT count FROM events WHERE event='ai_plan_exhausted'").get()).toEqual({ count: 1 });
  });

  it('rejects a generated plan that exceeds the user’s time budget', async () => {
    const db = store(); mock.create.mockResolvedValue(success({ ...plan, weeklyRoutine: [{ action: 'Read', frequency: 'Daily', minutesPerWeek: 300 }] }));
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(2);
  });

  it.each([
    { field: 'firstWeek', category: 'first_week_budget', invalid: { ...plan, firstWeek: [{ ...plan.firstWeek[0], minutes: 6 }, ...plan.firstWeek.slice(1)] } },
    { field: 'weeklyRoutine', category: 'weekly_budget', invalid: { ...plan, weeklyRoutine: [{ action: 'Read', frequency: 'Three times a week', minutesPerWeek: 31 }] } },
  ])('repairs a rejected $field budget with specific bounded feedback and a fresh reservation', async ({ field, category, invalid }) => {
    const db = store();
    const reserve = vi.spyOn(db, 'reserve');
    mock.create.mockResolvedValueOnce(success(invalid)).mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, db)).resolves.toEqual(plan);
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[0][0].instructions).not.toContain('REPAIR REQUIRED');
    expect(mock.create.mock.calls[1][0].instructions).toContain(`${field} exceeded 30 minutes`);
    expect(mock.create.mock.calls[1][0].instructions).toContain('firstWeek total <= 30 AND weeklyRoutine total <= 30');
    expect(mock.create.mock.calls[1][0]).toMatchObject({ max_output_tokens: 3000, store: false });
    expect(reserve.mock.calls[1][1]).toBeGreaterThan(reserve.mock.calls[0][1]);
    expect(db.db.prepare('SELECT count FROM events WHERE event=?').get(`ai_plan_invalid_${category}`)).toEqual({ count: 1 });
    expect(db.db.prepare("SELECT count FROM events WHERE event='ai_plan_recovered'").get()).toEqual({ count: 1 });
    expect(db.db.prepare("SELECT count FROM events WHERE event='ai_plan_exhausted'").get()).toBeUndefined();
  });

  it('repairs a plan with no regular first-week action while keeping recovery and maintenance', async () => {
    const conditional = {
      ...plan,
      firstWeek: [
        { kind: 'practice', title: 'Use the fallback', detail: 'If you are tired, read one page.', minutes: 5 },
      ],
    };
    mock.create.mockResolvedValueOnce(success(conditional)).mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, store())).resolves.toEqual(plan);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Include at least one concrete one-time action');
  });

  it('offers prepared follow-up questions after one failure, retaining the reservation', async () => {
    const db = store(); mock.create.mockRejectedValue(new Error('Timeout'));
    const result = await makeFollowups(intake, db);
    expect(result.fallback).toBe(true); expect(result.questions.map((q) => q.id)).toEqual(['q1', 'q2']);
    expect(mock.create).toHaveBeenCalledTimes(1);
    expect(db.db.prepare('SELECT reconciled FROM reservations').get()).toEqual({ reconciled: 0 });
  });

  it('uses fallback questions without a key and makes no provider request', async () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    const db = store(); await expect(makeFollowups(intake, db)).resolves.toMatchObject({ fallback: true });
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).not.toHaveBeenCalled();
    expect(db.db.prepare('SELECT COUNT(*) AS count FROM reservations').get()).toEqual({ count: 0 });
  });

  it('makes no provider request when the durable budget cannot be reserved', async () => {
    const db = store(0);
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
    await expect(makeFollowups(intake, db)).resolves.toMatchObject({ fallback: true });
    expect(mock.create).not.toHaveBeenCalled();
  });

  it('keeps overlapping in-flight generations within the same allowance', async () => {
    const db = store(50_000);
    const release: ((value: ReturnType<typeof success>) => void)[] = [];
    mock.create.mockImplementation(() => new Promise((resolve) => release.push(resolve)));
    const running = Promise.allSettled(Array.from({ length: 10 }, () => makePlan(input, db)));
    const reserved = db.db.prepare('SELECT SUM(amount_micros) AS total FROM reservations').get() as { total: number };
    expect(reserved.total).toBeLessThanOrEqual(50_000);
    expect(release.length).toBeGreaterThan(0);
    expect(release.length).toBeLessThan(10);
    release.forEach((resolve) => resolve(success(plan)));
    const outcomes = await running;
    expect(outcomes.filter((result) => result.status === 'fulfilled')).toHaveLength(release.length);
    for (const result of outcomes) if (result.status === 'rejected') expect(result.reason).toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
  });

  it('fails closed without another AI call when usage storage fails', async () => {
    const db = store(); mock.create.mockResolvedValue(success(plan));
    vi.spyOn(db, 'reconcile').mockImplementation(() => { throw new Error('Disk unavailable'); });
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(1);
  });

  it('does not persist personal answers or log raw provider errors', async () => {
    const db = store(); mock.create.mockRejectedValue(new Error('PRIVATE_GOAL PRIVATE_MOTIVATION'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    const stored = JSON.stringify(['reservations', 'events', 'requests', 'rate_limits'].flatMap((table) => db.db.prepare(`SELECT * FROM ${table}`).all()));
    expect(stored).not.toContain('PRIVATE_'); expect(log).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled(); expect(warn).not.toHaveBeenCalled();
  });
});
