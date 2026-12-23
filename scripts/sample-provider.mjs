// Local test double for the Responses API. Bound to loopback only, no requests go upstream.
// Exercise the actual SDK, format validators, usage accounting, routes and UI without a key.
import { createServer } from 'node:http';

const examples = [
  [
    'Walk my neighborhood',
    'A scenic walk|A new walking route each week|A walk with a friend',
    'Walk to a landmark you can see. Turn around halfway through your time.',
    'notice one thing you’ve never seen on your street',
    'shoe',
    'A new loop|A tree tour|A sunrise route|A photo walk|A friend’s favorite walk|A map of my favorite spots',
  ],
  [
    'Read for the plot',
    'Wry sci-fi|Cozy mystery|Fantastic worlds',
    'Try the first page of All Systems Red by Martha Wells.',
    'mark the line that makes you curious',
    'book',
    'All Systems Red|A Psalm for the Wild-Built|The Long Way to a Small, Angry Planet|The Hitchhiker’s Guide to the Galaxy|The Cybernetic Tea Shop|To Be Taught, If Fortunate',
  ],
  [
    'Build things that move',
    'A little wheeled robot|A marble run|A hand-cranked puppet',
    'Try fitting the wheels to the chassis, following the kit diagram.',
    'spin a wheel by hand and watch where it catches',
    'robot',
    'A tiny wheeled robot|A marble run|A hand-cranked puppet|A wind-powered car|A cardboard automaton|My own kinetic sculpture',
  ],
  [
    'Collect family stories',
    'A photo from childhood|An old recipe|A family tradition',
    'Pick a picture and ask someone, “What happened just after this?”',
    'save a detail you want to remember, with permission',
    'heart',
    'Childhood photos|A favorite recipe|Growing up|A first job|A family road trip|A little book of stories',
  ],
  [
    'Make room for quiet',
    'Birdsong outside|A mindful cup of tea|An evening sketch',
    'Sit by an open window and find the sound farthest away.',
    'listen for a closer sound until it fades',
    'plant',
    'Listening at home|A garden pause|Quiet mornings|A tea ritual|A fall sound walk|My favorite pause',
  ],
  [
    'Get to know my spending',
    'Food on the go|Recurring subscriptions|Weekend outings',
    'Open one recent statement and circle the first purchase in your chosen category.',
    'label it worth repeating or worth a second look',
    'coin',
    'My first spending snapshot|Patterns|One change|A low-cost weekend|An expense I value|A year of choices',
  ],
  [
    'Sketch small wonders',
    'A houseplant|A favorite mug|The view from my window',
    'Draw the biggest shape in the subject with one unbroken pencil line.',
    'add one shadow using the side of the pencil',
    'paint',
    'A plant portrait|A favorite mug|A street scene|A hand study|An illustrated recipe|My little gallery',
  ],
];

const categories = [
  'Move more',
  'Read or learn',
  'Make something',
  'Connect more',
  'Find calm',
  'Work & money',
];
const surprises = [
  'A sunset scavenger hunt',
  'An audiobook on a walk',
  'A dancing cardboard automaton',
  'A tiny family podcast',
  'A slow photo walk',
  'A no-spend weekend adventure',
  'A postcard from my own street',
];
// The server chooses the open decisions. A new branch or an edit can
// legitimately shift these to a different turn in the conversation.
const life = {
  setting: [
    'Where could you do this without a special trip?',
    ['A quiet corner at home', 'A shared workspace', 'A public place nearby'],
    'plant',
  ],
  commitment: [
    'What needs to stay protected in your week?',
    ['Family dinners', 'My changing shifts', 'An early bedtime'],
    'clock',
  ],
  budget: [
    'What can you set aside for this?',
    ['Keep it free', 'Up to $20 total', 'Up to $60 total', 'I’d rather skip this'],
    'coin',
  ],
  support: [
    'How should your agent check in after a missed week?',
    ['Ask gently what happened', 'Ask directly for my next attempt', 'Help me try an easier version'],
    'heart',
  ],
};
function demo(data, format) {
  const a = data.answers?.map((t) => t.answer) ?? [];
  let id = categories.indexOf(a[0]);
  if (a[0] === 'Read for pleasure') id = 1;
  if (a[0] === 'Save family stories') id = 3;
  if (id < 0) id = 6; // Sketching or a free-form starting point.
  const [title, options, action, small, prop, path] = examples[id];
  const things = options.split('|');
  const starter = a[1] ?? things[0];
  const access = data.answers?.find((t) => t.dimension === 'resources')?.answer;
  const budget = data.answers?.find((t) => t.dimension === 'budget')?.answer;
  const library = id === 1 && access === 'Help me borrow a book';
  const need = library || (id === 2 && access === 'Find me a beginner kit');
  const resource = library
    ? {
        scope: 'nearby',
        title: 'Find a library near you',
        purpose: 'Check the library catalog for a free copy of your first book.',
        query: 'free public library book catalog',
      }
    : need
      ? {
          scope: 'anywhere',
          title: 'Start with the right kit',
          purpose: 'Look for a kit with the parts for your first build.',
          query:
            starter +
            ' beginner kit ' +
            (starter.includes('robot') ? 'Pololu Romi chassis wheels motors' : '') +
            (budget === 'Up to $60 total' ? ' up to $60 total' : ''),
        }
      : null;
  if (format === 'pal_vision') {
    const destinations = [
      [
        'Discover a favorite walk in every season',
        'A regular morning walk that gives me energy',
        'Explore my city on foot',
      ],
      [
        'A reading ritual I can get lost in',
        'Build a collection of favorite books',
        'Time to read and share favorite passages',
      ],
      ['A collection of moving inventions', 'My own miniature mechanical world', 'A regular tinkering night'],
      ['A family storytelling ritual', 'A collection of family memories', 'Reconnect through shared recipes'],
      ['A peaceful start to my day', 'A pocket of quiet outdoors', 'A year of short nature observations'],
      [
        'Finish a personal spending audit',
        'A calmer way to review spending',
        'A regular check on what brings me joy',
      ],
      [
        'A sketching habit that helps me notice details',
        'A gallery of ordinary wonders',
        'A regular date with my sketchbook',
      ],
    ];
    return {
      reaction: 'I can picture a whole year growing out of this!',
      question: 'A year from now, which would you love to look back on?',
      visions: destinations[id].map((label, index) => ({
        title: label,
        kind:
          id === 5 && index === 0
            ? 'single'
            : (id === 2 && index !== 2) || ([1, 3, 6].includes(id) && index === 1)
              ? 'series'
              : 'practice',
        prerequisite: id === 0 ? 'setting' : id === 4 ? 'none' : 'resources',
      })),
    };
  }
  if (format === 'pal_targets') {
    const kind = data.vision?.kind ?? 'practice';
    const minutes = Math.min(15, Math.floor(data.weeklyMinutes / 2));
    const targets =
      kind === 'series'
        ? [6, 4, 3].map((count) => ({
            kind: 'total',
            count,
            minutesPerUnit: Math.min(120, data.weeklyMinutes * 5),
            unit: [
              'routes',
              'books',
              'different mechanical builds',
              'family stories',
              'quiet places',
              'reviews',
              'sketches',
            ][id],
          }))
        : kind === 'single'
          ? [
              'One spending category audited',
              'A full month of spending reviewed',
              'A review of regular subscriptions',
            ].map((finish) => ({ kind: 'once', finish }))
          : [
              [minutes, 2, 40],
              [minutes, 1, 36],
              [Math.floor(data.weeklyMinutes / 3), 3, 44],
            ].map(([m, sessions, count]) => ({
              kind: 'weeks',
              minutes: m,
              sessions,
              count,
              activity: id === 0 ? 'Take a scenic walk' : title,
            }));
    return {
      reaction:
        kind === 'series'
          ? 'I’ve saved time for a few wobbly prototypes!'
          : 'I’ve left room for travel, rainy days and busy mornings.',
      question: 'Which target feels right for this year?',
      targets,
    };
  }
  if (format === 'pal_discovery') {
    const prompts = {
      outcome: ['Which would you love to try first?', things, prop],
      personal_value:
        id === 0
          ? [
              'What draws you to walking?',
              ['The scenery', 'More energy', 'Time to catch up with a friend'],
              'heart',
            ]
          : [
              'What would make that feel worth your time?',
              ['The joy of figuring it out', 'A break from my screen', 'Sharing it with someone'],
              'heart',
            ],
      experience: [
        'How often have you done this in the past month?',
        ['I’m starting from zero', 'Once or twice', 'Most weeks'],
        prop,
      ],
      resources: [
        'What do you have for ' + starter.toLowerCase() + '?',
        id === 2
          ? ['Find me a beginner kit', 'I already have the parts', 'I want to use recycled materials']
          : id === 1
            ? ['Help me borrow a book', 'I have a book ready', 'I can borrow one from a friend']
            : ['Everything I need', 'I’d like a free way in', 'A friend can help'],
        'gift',
      ],
      cue: [
        'Imagine a normal week. When would you slip this in?',
        ['Right after waking up', 'After the dishes', 'On my lunch break'],
        'clock',
      ],
      friction: [
        'The week went sideways. What got in the way?',
        ['I ran out of time', 'I lost interest', 'I didn’t know how to start'],
        'shoe',
      ],
      recovery:
        id === 0
          ? [
              'If a week slips by, what gets you moving again?',
              ['Two minutes at my usual time', 'Join a friend for one walk', 'Move my walk to lunch'],
              'heart',
            ]
          : [
              'Which backup would you actually take?',
              ['A two-minute version', 'Try again tomorrow morning', 'Ask for a little help'],
              'heart',
            ],
      adaptation: [
        'What would tell you it’s time to try a different approach?',
        ['Two weeks below my target', 'The challenge disappears', 'I stop looking forward to it'],
        'star',
      ],
      ...life,
      setting:
        id === 0
          ? [
              'What’s an easy walk from your door?',
              ['A path through a park', 'A few quiet blocks', 'A covered walkway'],
              'shoe',
            ]
          : life.setting,
    };
    // pal_explore reuses the first two sample prompts before there is a decision list.
    const open = data.openDecisions ?? { [a.length === 1 ? 'outcome' : 'personal_value']: true };
    const complete = !Object.keys(open).length;
    const dimension = Object.keys(prompts).find((d) => d in open) ?? Object.keys(open)[0] ?? 'progress';
    const [question, choices, item] = prompts[dimension] ?? [
      'What would you like to keep?',
      ['A photo', 'A note', 'Just my total'],
      'star',
    ];
    const reaction =
      {
        outcome: 'Let’s see what catches your eye.',
        personal_value: 'I’m picturing ' + starter.toLowerCase() + '. Let’s give it a reason to stick.',
        experience: 'Let’s get the starting point right.',
        resources: 'I’ll build around what you can access.',
        cue: 'Time to find a spot in your week.',
        friction: 'Now let’s protect that little window.',
        recovery: 'I’ll make room for a second chance.',
        adaptation: 'Let’s pick a sign that it’s time for a change.',
        support: 'You get to choose how your agent helps.',
      }[dimension] ?? 'Your plan is taking shape.';
    return {
      learned: a.length >= 2 ? [{ factor: 'aim', turn: 2, quote: starter.slice(0, 90) }] : [],
      irrelevant: [],
      unresolved: complete ? null : question,
      dimension,
      decision: dimension,
      question,
      options: choices,
      reaction: reaction.slice(0, 110),
      art: [item, 'star', 'heart'],
      hatIdea: a.length === 1 ? surprises[id] : null,
      style: a.length % 3 === 1 ? 'matchup' : a.length % 3 === 2 ? 'moment' : 'choice',
      prop: item,
      resource,
    };
  }
  if (format === 'pal_adjustment')
    return {
      suggestion:
        'At your next break, try the smallest part alongside someone you trust. Stop after two minutes and tell them what felt different.',
    };
  const intent = data.revision?.intent;
  const goal = data.goal;
  const finite = goal.kind === 'once';
  const recurring = goal.kind === 'weeks';
  const min = Math.max(1, Math.min(20, data.minutesPerWeek - (need ? 4 : 0)));
  const aim = intent === 'idea' ? things[(things.indexOf(starter) + 1) % 3] : starter;
  const subject = aim.slice(0, 58);
  const steps = path
    .split('|')
    .concat([
      'A miniature cable car',
      'A windmill',
      'A turning carousel',
      'A working drawbridge',
      'A jumping frog',
      'A swinging pendulum',
    ]);
  if (things.includes(subject) && subject !== things[0]) {
    const j = steps.indexOf(subject);
    if (j >= 0) steps[j] = steps[0];
    steps[0] = subject;
  }
  const cue = data.answers.find((t) => t.dimension === 'cue')?.answer ?? 'After Saturday breakfast';
  const duration = recurring ? goal.minutes : intent === 'easier' ? Math.max(1, Math.floor(min / 2)) : min;
  const pace = goal.count > 1 && 12 % goal.count === 0 ? ', one every ' + 12 / goal.count + ' months' : '';
  const activeWeek = recurring
    ? goal.sessions + ' ' + (goal.sessions === 1 ? 'day' : 'days') + ' a week'
    : '';
  const buildTests = new Map([
    ['A tiny wheeled robot', 'Does it roll across the table without losing a wheel?'],
    ['A marble run', 'Does a marble travel from the start to the tray in one go?'],
    ['A hand-cranked puppet', 'Does the puppet wave when you turn the handle?'],
    ['A wind-powered car', 'Does the sail catch enough air to move the car?'],
    ['A cardboard automaton', 'Does the figure rise and fall as you turn the axle?'],
    ['My own kinetic sculpture', 'Can you start a chain of two different movements?'],
  ]);
  const first =
    subject === things[0] ? action : 'Try a five-minute experiment with ' + subject.toLowerCase() + '.';
  return {
    scope: finite ? 'one_off' : 'year',
    scopeEvidence: finite ? data.chosenHorizon : null,
    starterAccess: need ? 'need_to_find' : 'not_needed',
    resourceEvidence: null,
    clarification: null,
    yearKind: finite ? null : recurring ? 'practice' : 'project_series',
    plan: {
      title: finite ? subject : title,
      resolution: finite
        ? 'I’ll finish my spending audit. My finish line is ' + goal.finish.toLowerCase() + '.'
        : recurring
          ? 'I’ll ' +
            goal.activity.toLowerCase() +
            ' for ' +
            duration +
            ' minutes, ' +
            activeWeek +
            ', for ' +
            goal.count +
            ' weeks this year.'
          : 'I’ll finish ' + goal.count + ' ' + goal.unit + ' in 12 months' + pace + '.',
      why:
        'You picked “' +
        String(a[2]).slice(0, 75) +
        '”. Starting with ' +
        subject.toLowerCase() +
        ' gives you a chance to enjoy that from day one.',
      successMeasure: finite
        ? goal.finish + '.'
        : recurring
          ? `A week counts when you reach ${duration} minutes on each of ${goal.sessions} different days.`
          : id === 2
            ? 'Count a build once when it moves the way you designed it to.'
            : `Count each finished result once, aiming for ${goal.count} ${goal.unit}.`,
      firstWeek: [
        ...(need
          ? [
              {
                title: library
                  ? 'Borrow a library book'
                  : (intent === 'first' ? 'Try a kit from a makerspace for ' : 'Find the kit for ') +
                    subject.toLowerCase(),
                detail: library
                  ? 'Check your local library’s catalog for All Systems Red by Martha Wells.'
                  : intent === 'first'
                    ? 'Ask a local makerspace whether you can try a rolling chassis before buying.'
                    : 'Check the illustrated parts list before ordering. For a rolling robot, look for a chassis with wheels and motors.',
                kind: 'acquire',
                minutes: 4,
              },
            ]
          : []),
        {
          kind: 'practice',
          title: (intent === 'first' ? 'Try a mini version of ' : 'Start with ') + subject.toLowerCase(),
          detail: cue + ', ' + first.charAt(0).toLowerCase() + first.slice(1),
          minutes: duration,
        },
      ],
      firstSession: {
        steps: [first, 'Then ' + small + '.'],
        finishAfterMinutes: duration,
        doneWhen: 'When the timer rings.',
        adjustIf: {
          signal: 'If the first step feels too big,',
          change: 'try just the opening move for two minutes.',
        },
      },
      weeklyRoutine: [
        {
          action: 'Spend ' + duration + ' minutes on ' + title.toLowerCase() + '.',
          frequency: (recurring ? goal.sessions + ' days a week · ' : 'Once a week · ') + cue,
          minutesPerSession: duration,
          sessionsPerWeek: recurring ? goal.sessions : 1,
          minutesPerWeek: recurring ? duration * goal.sessions : duration,
        },
      ],
      minimumVersion: id === 0 ? 'Walk for one minute, then turn back.' : 'For two minutes, ' + small + '.',
      obstaclePlan:
        id === 0
          ? 'If I miss a week, I’ll walk for two minutes at my next usual cue. I’ll return to the full walk the day after.'
          : 'If the week fills up, ' + small + ' at the next opportunity.',
      resourceBrief: need ? { ...resource, actionIndex: 0 } : null,
      yearPath: finite
        ? null
        : {
            stages: Array.from(
              { length: recurring ? 4 : goal.count },
              (_, i) => steps[i] ?? 'A final experiment',
            ).map((s, i) => ({
              throughMonth: Math.ceil((12 * (i + 1)) / (recurring ? 4 : goal.count)),
              title: s,
              detail: 'Use your weekly session to explore ' + s.toLowerCase() + '.',
              check: recurring
                ? 'Have you reached ' +
                  Math.floor((goal.count * (i + 1)) / 4) +
                  ' weeks with ' +
                  activeWeek +
                  ' at your chosen pace?'
                : (buildTests.get(s) ?? 'Can you show one result from ' + s.toLowerCase() + '?'),
              nextAttempt: 'Try a second version with one small detail changed.',
              adjustment: 'Cut the session in half and test a single part.',
            })),
          },
      reflection: 'What was the bit you wanted to keep doing?',
      encouragement: 'Keep following that spark. I’ve saved your place.',
    },
  };
}

// Offline fixtures only. The live service uses structured model responses.
function scripted(data, format) {
  const answers = data.answers ?? [];
  const a = answers.map((t) => t.answer);
  const get = (dim) => answers.find((t) => t.dimension === dim)?.answer;
  const work =
    data.focus?.kind === 'work_skill' ||
    a.some((t) =>
      /(?:skill|excel|spreadsheet|pivot table).*(?:at work|job|for work)|store manager|inventory manager|teach middle school/i.test(
        t,
      ),
    );
  if (work && format === 'pal_explore') {
    const role =
      get('role') ?? a[0].match(/store manager|inventory manager|teach middle school/i)?.[0] ?? null;
    const teaching = /teach/i.test(role ?? '');
    const application =
      get('application') ?? a[0].match(/weekly quiz results|stock discrepancies/i)?.[0] ?? null;
    const subject =
      get('skill') ?? a[0].match(/spreadsheet formulas|Excel(?: formulas)?|pivot tables/i)?.[0] ?? null;
    const reason = get('personal_value') ?? a[0].match(/find gaps/i)?.[0] ?? null;
    const focus = { kind: 'work_skill', role, subject, application, reason };
    const ask = (dimension, question, options, reaction) => ({
      focus,
      learned: [],
      next: {
        dimension,
        question,
        options,
        decision: dimension,
        reaction,
        style: 'choice',
        prop: 'book',
        art: [],
        hatIdea: null,
      },
    });
    if (!role)
      return ask(
        'role',
        'What kind of work do you do?',
        ['I run a retail store', 'I teach a class', 'I manage a team'],
        'Let’s start with your day job.',
      );
    if (!application)
      return ask(
        'application',
        'What’s one task you’d love to make easier?',
        teaching
          ? ['Spot gaps in weekly quiz results', 'Review attendance trends', 'Summarize class feedback']
          : /store|inventory|retail/i.test(role)
            ? ['Find stock discrepancies', 'Compare sales across shifts', 'Forecast weekly orders']
            : ['Summarize weekly reports', 'Review team capacity', 'Track a budget'],
        'Let’s pick a real task you face.',
      );
    if (!subject)
      return ask(
        'skill',
        'Which skill would you like to use for that task?',
        ['Spreadsheet formulas', 'Pivot tables', 'Data visualization'],
        'You can name a tool you already use.',
      );
    if (!reason)
      return ask(
        'personal_value',
        'What difference would that make to your day?',
        ['Spend less time double-checking', 'Spot errors before they spread', 'Explain decisions to my team'],
        'Let’s give your new skill a purpose.',
      );
    return {
      focus,
      learned: [],
      next: {
        dimension: 'vision',
        question: 'What would you love to be able to do by next year?',
        reaction: 'Now I can see where this could take you!',
        visions: [
          /quiz/i.test(application)
            ? 'Use ' + subject + ' to decide what to reteach'
            : /stock/i.test(application)
              ? 'Use ' + subject + ' to catch stock errors'
              : 'Make decisions independently with ' + subject,
          'Build a reusable ' + subject + ' template',
          'Teach a teammate to use ' + subject,
        ].map((title) => ({ title: title.slice(0, 72), kind: 'milestone', prerequisite: 'none' })),
      },
    };
  }
  if (work && format === 'pal_targets') {
    const task = data.focus.application;
    const unit = /quiz/i.test(task)
      ? 'quiz reports checked for learning gaps'
      : /stock/i.test(task)
        ? 'stock reconciliations checked by hand'
        : (task.split(' ').slice(-2).join(' ') + ' reviews').slice(0, 46);
    return {
      reaction: 'There’s room to build confidence between attempts.',
      question: 'How many would feel right?',
      targets: [12, 6, 4].map((count) => ({
        kind: 'total',
        unit,
        count,
        minutesPerUnit: Math.min(60, data.weeklyMinutes * 3),
      })),
    };
  }
  if (work && format === 'pal_discovery') {
    const done = !Object.keys(data.openDecisions).length;
    const prompts = {
      experience: [
        'What can you do with this tool today?',
        ['I’m new to it', 'Follow an example', 'Solve simple cases on my own'],
      ],
      personal_value: [
        'What would spotting these gaps help you do?',
        ['Give students faster feedback', 'Have a calmer Monday', 'Save time after school'],
      ],
      cue: [
        'When could you try a new example?',
        ['After lunch on Fridays', 'Before the weekly review', 'After my first coffee'],
      ],
      friction: [
        'What might stop you from trying?',
        ['The day gets busy', 'I get stuck on an error', 'I forget the steps'],
      ],
      recovery: [
        'How would you restart after a busy week?',
        ['Try one row at my next break', 'Redo a familiar example', 'Book a shorter session'],
      ],
      ...life,
    };
    const dimension =
      Object.keys(prompts).find((d) => d in data.openDecisions) ??
      Object.keys(data.openDecisions)[0] ??
      'progress';
    const [question, options] = prompts[dimension] ?? prompts.recovery;
    return {
      dimension,
      question,
      options,
      decision: dimension,
      learned: [],
      irrelevant: [],
      unresolved: done ? null : question,
      reaction: done ? 'Your year is taking shape!' : 'Let’s fit this into your actual week.',
      style: 'choice',
      prop: 'star',
      art: [],
      hatIdea: null,
      resource: null,
    };
  }
  if (work && format === 'resolution_plan_result') {
    const { subject, application, role, reason } = data.focus;
    const count = data.goal.count;
    const use =
      (/^(?:weekly quiz results|stock discrepancies)$/i.test(application) ? 'analyze ' : '') +
      application.toLowerCase();
    const minutes = Math.min(data.minutesPerWeek, 15);
    const quiz = /quiz/i.test(application),
      stock = /stock/i.test(application);
    const steps = /pivot/i.test(subject)
      ? [
          'Enter five made-up rows with a category and an amount.',
          'Create a pivot table with category as rows and amount as values.',
        ]
      : /visual/i.test(subject)
        ? ['Make up two weeks of sample numbers.', 'Plot them side by side and mark the largest change.']
        : quiz
          ? [
              'Pretend 12 students took a quiz. In A2 and A3, enter 9 and 5 correct answers for two questions.',
              'Enter =A2/12 in B2 and fill down. Check the result against your own calculation.',
            ]
          : [
              'Create two columns of sample figures. Put 12 in A2 and 9 in B2.',
              'Enter =A2-B2 in C2. Change B2 and check the result.',
            ];
    const skill = subject === 'Spreadsheet formulas' ? 'spreadsheet formulas' : subject;
    const proof = quiz
      ? 'choose one topic to reteach'
      : stock
        ? 'trace one stock mismatch to its cause'
        : 'explain one decision I would change';
    const titles = quiz
      ? ['Item scores', 'A class summary', 'A comparison across quizzes', 'A reteaching plan']
      : ['A two-column check', 'An exception report', 'A comparison by category', 'A reusable review sheet'];
    const context = /teach/i.test(role)
      ? 'When you teach a class, one wrong answer can hide a pattern.'
      : /retail|store/i.test(role)
        ? 'In a retail store, one wrong stock count can change an order.'
        : 'Your role (“' + role + '”) gives you a chance to test this right away.';
    return {
      scope: 'year',
      scopeEvidence: null,
      yearKind: 'milestone',
      starterAccess: 'not_needed',
      resourceEvidence: null,
      clarification: null,
      plan: {
        title: quiz
          ? 'From quiz scores to better lessons'
          : stock
            ? 'Catch stock errors before reordering'
            : subject.slice(0, 65) + ' in action',
        resolution: quiz
          ? 'I’ll use ' +
            skill +
            ' to analyze ' +
            count +
            ' sets of quiz results this year and decide what to reteach after each one.'
          : 'I’ll use ' +
            skill +
            ' to ' +
            use +
            ' ' +
            count +
            ' times this year. Each time I’ll ' +
            proof +
            '.',
        why: context + ' You want to ' + (get('personal_value') ?? reason).toLowerCase() + '.',
        successMeasure: 'Count a result when you verify it by hand and ' + proof + ' without help.',
        firstWeek: [
          {
            title: quiz ? 'Compare two quiz questions' : 'Test a small example',
            detail: get('cue') + ', use ' + skill + ' to ' + use + ' with invented numbers.',
            minutes,
            kind: 'practice',
          },
        ],
        firstSession: {
          steps,
          finishAfterMinutes: minutes,
          doneWhen: 'You can verify one answer by hand.',
          adjustIf: { signal: 'If the example is confusing,', change: 'Work through just the first row.' },
        },
        weeklyRoutine: [
          {
            action: 'Try a new example.',
            frequency: get('cue'),
            minutesPerSession: minutes,
            sessionsPerWeek: 1,
            minutesPerWeek: minutes,
          },
        ],
        minimumVersion: 'Verify just one row by hand.',
        obstaclePlan: 'If the week gets away from me, I’ll try one row after lunch.',
        resourceBrief: null,
        yearPath: {
          stages: titles.map((title, i) => ({
            throughMonth: 3 * (i + 1),
            title,
            detail: 'Use sample data to ' + use + '.',
            check: 'After ' + Math.floor((count * (i + 1)) / 4) + ' results, can you ' + proof + '?',
            nextAttempt: 'Test another row with a different value.',
            adjustment: 'Start with a single comparison.',
          })),
        },
        reflection: 'Which result changed a decision?',
        encouragement: 'Keep the examples you’ll use again.',
      },
    };
  }
  if (format !== 'pal_explore') return demo(data, format);
  const focus = {
    kind: 'activity',
    subject: a[1] ?? null,
    reason: a[2] ?? null,
    role: null,
    application: null,
  };
  if (a.length >= 3)
    return { focus, learned: [], next: { dimension: 'vision', ...demo(data, 'pal_vision') } };
  const { learned, irrelevant, unresolved, resource, ...next } = demo(data, 'pal_discovery');
  if (a.length === 1 && ['Work & money', 'Read or learn'].includes(a[0])) {
    next.options.push('Learn a skill for my job');
    next.art.push('target');
  }
  return { focus, learned, next };
}

createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/v1/responses') return res.writeHead(404).end();
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try {
    const body = JSON.parse(raw),
      data = JSON.parse(body.input);
    let output;
    if (body.tools) {
      const library = data.area === 'Boston, MA' && data.query.includes('library');
      const text = library
        ? 'Fit: Search the library catalog for a book. '
        : 'Fit: The chassis kit includes two motors, two wheels and a ball caster. ';
      output = [
        { type: 'web_search_call', status: 'completed', action: { type: 'search', queries: [data.query] } },
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text,
              annotations:
                library || data.query.includes('Pololu')
                  ? [
                      {
                        type: 'url_citation',
                        title: library ? 'Boston Public Library' : 'Pololu Romi Chassis Kit',
                        url: library ? 'https://www.bpl.org/' : 'https://www.pololu.com/product/3500',
                        start_index: text.length,
                      },
                    ]
                  : [],
            },
          ],
        },
      ];
    } else {
      const response = scripted(data, body.text.format.name);
      // Guided annual plans get their checkpoint months from the app.
      if (data.vision && data.goal && response.plan?.yearPath) {
        for (const stage of response.plan.yearPath.stages) delete stage.throughMonth;
      }
      output = [
        {
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: JSON.stringify(response), annotations: [] }],
        },
      ];
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        id: 'sample',
        object: 'response',
        status: 'completed',
        output,
        usage: { input_tokens: 0, output_tokens: 0 },
      }),
    );
  } catch {
    res.writeHead(400).end();
  }
}).listen(Number(process.env.SAMPLE_PORT || 3049), '127.0.0.1');
