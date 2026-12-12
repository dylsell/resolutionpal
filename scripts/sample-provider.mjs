// Local test double for the Responses API. Bound to loopback only, no requests go upstream.
// Exercise the actual SDK, format validators, usage accounting, routes and UI without a key.
import { createServer } from 'node:http';

const examples = [
  [
    'Walk my neighborhood',
    'A park loop|A different street each week|A walk with a friend',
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
function demo(data, format) {
  const a = data.answers?.map((t) => t.answer) ?? [];
  let id = categories.indexOf(a[0]);
  if (id < 0) id = 6;
  const [title, options, action, small, prop, path] = examples[id];
  const things = options.split('|');
  const starter = a[1] ?? things[0];
  const need = id === 2 && a[5] === 'Find me a beginner kit';
  const resource = need
    ? {
        scope: 'anywhere',
        title: 'Start with the right kit',
        purpose: 'Look for a kit with the parts for your first build.',
        query:
          starter + ' beginner kit ' + (starter.includes('robot') ? 'Pololu Romi chassis wheels motors' : ''),
      }
    : null;
  if (format === 'pal_targets') {
    const dose = Math.min(5, Math.floor(data.weeklyMinutes / 2));
    if (id === 0) {
      const minutes = Math.min(5, Math.floor(data.weeklyMinutes / 5));
      return {
        reaction: 'I’ve left room for travel, rainy days and busy mornings.',
        question: 'Which walking goal would you be proud of a year from now?',
        targets: [
          { kind: 'weeks', activity: 'Walk', minutes, sessions: 5, count: 40 },
          { kind: 'weeks', activity: 'Walk', minutes: dose, sessions: 2, count: 36 },
          { kind: 'total', unit: 'different walking routes', count: 12 },
        ],
      };
    }
    return {
      reaction: 'I’ve left some space for the weeks life gets in the way.',
      question: 'What would feel like a win a year from now?',
      targets: [
        {
          kind: 'total',
          count: 6,
          unit: [
            'neighborhood routes',
            'books',
            'different builds',
            'family stories',
            'quiet places',
            'spending reviews',
            'sketches',
          ][id],
        },
        {
          kind: 'weeks',
          activity: title,
          count: 40,
          sessions: Math.min(5, Math.floor(data.weeklyMinutes / dose)),
          minutes: dose,
        },
        { kind: 'once', finish: starter.slice(0, 46) },
      ],
    };
  }
  const turns = [
    ['outcome', 'Which would you love to try first?', things, prop],
    [
      'personal_value',
      'What would make that feel worth your time?',
      ['The joy of figuring it out', 'A break from my screen', 'Sharing it with someone'],
      'heart',
    ],
    [
      'experience',
      'How often have you done this in the past month?',
      ['I’m starting from zero', 'Once or twice', 'Most weeks'],
      prop,
    ],
    null, // The goal is generated separately.
    [
      'resources',
      'What do you have for ' + starter.toLowerCase() + '?',
      id === 2
        ? ['Find me a beginner kit', 'I already have the parts', 'I want to use recycled materials']
        : ['Everything I need', 'I’d like a free way in', 'A friend can help'],
      'gift',
    ],
    [
      'cue',
      'Imagine a normal week. When would you slip this in?',
      ['Right after waking up', 'After the dishes', 'On my lunch break'],
      'clock',
    ],
    [
      'friction',
      'The week went sideways. What got in the way?',
      ['I ran out of time', 'I lost interest', 'I didn’t know how to start'],
      'shoe',
    ],
    [
      'recovery',
      'Which backup would you actually take?',
      ['A two-minute version', 'Try again tomorrow morning', 'Ask for a little help'],
      'heart',
    ],
    [
      'adaptation',
      'What would tell you it’s time to try a different approach?',
      ['Two weeks below my target', 'The challenge disappears', 'I stop looking forward to it'],
      'star',
    ],
  ];
  if (id === 0) {
    turns[1] = [
      'personal_value',
      'What draws you to walking?',
      ['The scenery', 'More energy', 'Time to catch up with a friend'],
      'heart',
    ];
    turns[4] = [
      'setting',
      'What’s an easy walk from your door?',
      ['A path through a park', 'A few quiet blocks', 'A covered walkway'],
      'shoe',
    ];
    turns[7] = [
      'recovery',
      'If a week slips by, what gets you moving again?',
      ['Two minutes at my usual time', 'Join a friend for one walk', 'Move my walk to lunch'],
      'heart',
    ];
  }
  if (format === 'pal_discovery') {
    const [dimension, question, choices, item] = turns[a.length - 1] ?? [
      'enjoyment',
      'What draws you in?',
      ['A photo', 'A note', 'Tell a friend'],
      'star',
    ];
    const complete = a.length >= 10;
    const reaction =
      [
        '',
        'Let’s see what catches your eye.',
        'I’m picturing ' + starter.toLowerCase() + '. Let’s give it a reason to stick.',
        'Let’s see where you’re starting.',
        'Let’s get the starting point right.',
        'I’ll build around what you can access.',
        'Time to find a spot in your week.',
        'Now let’s protect that little window.',
        'I’ll make room for a second chance.',
        'Let’s catch the signs you might want a change.',
        'We’ve got a way in and a way back.',
      ][a.length] ?? 'Your plan is taking shape.';
    return {
      learned: complete
        ? [
            'aim',
            'taste',
            'motivation',
            'scope',
            'experience',
            'access',
            'context',
            'friction',
            'rhythm',
            'success',
          ].map((factor, i) => ({
            factor,
            turn: [2, 2, 3, 5, 4, 6, 7, 8, 7, 5][i],
            quote: a[[2, 2, 3, 5, 4, 6, 7, 8, 7, 5][i] - 1].slice(0, 90),
          }))
        : [{ factor: 'aim', turn: 2, quote: starter.slice(0, 90) }].filter(() => a.length >= 2),
      irrelevant: [],
      unresolved: complete ? null : question,
      dimension: complete ? (Object.keys(data.openDecisions)[0] ?? dimension) : dimension,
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
  const steps = path.split('|');
  if (things.includes(subject) && subject !== things[0]) {
    const j = steps.indexOf(subject);
    if (j >= 0) steps[j] = steps[0];
    steps[0] = subject;
  }
  const cue = a[6] ?? 'After Saturday breakfast';
  const duration = recurring ? goal.minutes : intent === 'easier' ? Math.max(1, Math.floor(min / 2)) : min;
  const focus = intent === 'bigger' ? ' and share one result with a friend each month' : '';
  const first =
    subject === things[0] ? action : 'Try a five-minute experiment with ' + subject.toLowerCase() + '.';
  return {
    scope: finite ? 'one_off' : 'year',
    scopeEvidence: finite ? a[4] : null,
    starterAccess: need ? 'need_to_find' : 'not_needed',
    resourceEvidence: null,
    clarification: null,
    yearKind: finite ? null : recurring ? 'practice' : 'project_series',
    plan: {
      title: finite ? subject : title,
      resolution: finite
        ? 'I’ll finish my first project, ' + subject.toLowerCase() + '.'
        : 'I’ll ' +
          title.toLowerCase() +
          (recurring
            ? ` for ${duration} minutes on ${goal.sessions} days in ${goal.count} weeks this year`
            : ` with ${goal.count} ${goal.unit} this year`) +
          focus +
          '.',
      why:
        'You picked “' +
        String(a[2]).slice(0, 75) +
        '”. Starting with ' +
        subject.toLowerCase() +
        ' gives you a chance to enjoy that from day one.',
      successMeasure: finite
        ? 'Complete the first attempt.'
        : recurring
          ? `A week counts when you reach ${duration} minutes on each of ${goal.sessions} different days.`
          : `Count each finished result once, aiming for ${goal.count} ${goal.unit}.`,
      firstWeek: [
        ...(need
          ? [
              {
                title:
                  (intent === 'first' ? 'Try a kit from a makerspace for ' : 'Find the kit for ') +
                  subject.toLowerCase(),
                detail:
                  intent === 'first'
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
              check: 'Can you show one result from ' + s.toLowerCase() + '?',
              nextAttempt: 'Try a second version with one small detail changed.',
              adjustment: 'Cut the session in half and test a single part.',
            })),
          },
      reflection: 'What was the bit you wanted to keep doing?',
      encouragement: 'Keep following that spark. I’ve saved your place.',
    },
  };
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
      const text = 'Fit: The chassis kit includes two motors, two wheels and a ball caster. ';
      output = [
        { type: 'web_search_call', status: 'completed', action: { type: 'search', queries: [data.query] } },
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text,
              annotations: data.query.includes('Pololu')
                ? [
                    {
                      type: 'url_citation',
                      title: 'Pololu Romi Chassis Kit',
                      url: 'https://www.pololu.com/product/3500',
                      start_index: text.length,
                    },
                  ]
                : [],
            },
          ],
        },
      ];
    } else {
      const response = demo(data, body.text.format.name);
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
