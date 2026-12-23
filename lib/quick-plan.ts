import { addDays, formatDate } from './dates';
import { ACTIVE_WEEKS } from './goal';
import { isSingleLineAnswer } from './quiz';
import type { Intake, ResolutionPlan, YearStage } from './types';

export const quickMinutes = [5, 10, 15, 20, 30];
export const quickCues = ['After breakfast', 'After lunch', 'After work', 'After dinner', 'Before bed'];
export const quickObstacles = ['Too little time', 'Low energy', 'I forget', 'I lose interest'];

export type QuickInput = {
  activity: string;
  minutes: number;
  days: number;
  weeks?: number;
  weekdays?: number[]; // Sunday is 0, as in Date.getDay().
  cue: string;
  obstacle: string;
  reason?: string;
  tiny?: string;
  startDate: string;
};

function line(value: unknown, min: number, max: number) {
  return (
    typeof value === 'string' &&
    isSingleLineAnswer(value) &&
    value.trim().length >= min &&
    value.length <= max
  );
}

export function isQuickInput(value: unknown): value is QuickInput {
  if (!value || typeof value !== 'object') return false;
  const { activity, minutes, days, weeks, weekdays, cue, obstacle, reason, tiny, startDate } =
    value as QuickInput;
  return (
    line(activity, 2, 46) &&
    quickMinutes.includes(minutes) &&
    (weeks === undefined || (Number.isInteger(weeks) && weeks >= 1 && weeks <= 52)) &&
    Number.isInteger(days) &&
    days >= 1 &&
    days <= 7 &&
    (weekdays === undefined ||
      (Array.isArray(weekdays) &&
        weekdays.length === days &&
        new Set(weekdays).size === days &&
        [...weekdays].every((d) => Number.isInteger(d) && d >= 0 && d < 7))) &&
    line(cue, 1, 60) &&
    quickObstacles.includes(obstacle) &&
    (reason === undefined || line(reason, 0, 180)) &&
    (tiny === undefined || line(tiny, 0, 140)) &&
    typeof startDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
    startDate >= '2020-01-01' &&
    startDate <= '2100-12-31' &&
    addDays(startDate, 0) === startDate
  );
}

type Activity = {
  label: string;
  hint?: RegExp;
  practice: string;
  next: string;
  projectTitle: string;
  why: string;
  tiny: string;
  gentle: string;
  playful: string;
  prompt: string;
  first: string;
  steps: [string, string];
  snag: [signal: string, change: string];
  twist: string;
  project: string;
};

// Match the six topics on the home page. Each tiny version includes an attempt
// at the activity itself, even when the full session won't fit.
export const quickActivities: Activity[][] = [
  [
    {
      label: 'Take a walk',
      hint: /\b(?:walk(?:s|ing)?|steps|hik(?:e|ing))\b/,
      gentle: 'Walk once around the room at an easy pace.',
      playful: 'Take a short walk and find three things the same color.',
      prompt: 'Set your walking shoes beside the door.',
      practice: 'walking',
      next: 'Choose a favorite landmark from your first walk. See how many different ways you can get there.',
      projectTitle: 'A route for every mood',
      why: 'A familiar street can still surprise you when you have time to look around.',
      tiny: 'Walk to the closest corner and back, or do one lap of the room.',
      first: 'Walk out and back',
      steps: [
        'Pick a familiar path close to home. Walk at a comfortable pace and notice something you usually pass by.',
        'At the halfway point, turn around. Look for one detail you could only see on the way back.',
      ],
      snag: [
        'The weather keeps you indoors.',
        'Try a loop through the hallway with a favorite song playing.',
      ],
      twist: 'Walk your usual loop in reverse and look for a new landmark.',
      project:
        'Build a short list of routes for different moods. Try a quiet one, a lively one and an indoor one.',
    },
    {
      label: 'Dance to favorite songs',
      hint: /\b(?:danc(?:e|ing)|choreography)\b/,
      gentle: 'Tap your feet to a chorus from your chair.',
      playful: 'Dance to the first song that comes up on shuffle.',
      prompt: 'Queue the first song so it’s ready when you press play.',
      practice: 'dancing to favorite songs',
      next: 'Start with the move you liked best. Add a second move for the verses and switch when the chorus hits.',
      projectTitle: 'Your own dance set',
      why: 'A favorite track can give you a private dance floor right where you are.',
      tiny: 'Put on one chorus and move to the beat.',
      first: 'Find a move for the chorus',
      steps: [
        'Play a familiar song. Sway or tap along until you can predict the beat.',
        'Pick one move to bring back each time the chorus hits. Repeat with the same track or queue another.',
      ],
      snag: ['The beat feels too fast.', 'Try moving on every other beat or switch to a slower song.'],
      twist: 'Try one familiar move to a completely different style of music.',
      project: 'Put together a personal dance set. Give each song a signature move and try them in a row.',
    },
    {
      label: 'Stretch and unwind',
      hint: /\b(?:stretch(?:ing)?|flexibility|mobility|yoga)\b/,
      gentle: 'Pause for one gentle, familiar stretch in your chair.',
      playful: 'Try a favorite stretch to the opening bars of a new song.',
      prompt: 'Leave a small note on your chair.',
      practice: 'stretching and unwinding',
      next: 'Revisit your most comfortable stretch and follow it with a different familiar movement. Pause between them.',
      projectTitle: 'A routine for small spaces',
      why: 'You get a few minutes to move at your own pace between parts of the day.',
      tiny: 'Take a comfortable stretch as if you just woke up.',
      first: 'Find two stretches you like',
      steps: [
        'Start with a gentle reach that already feels familiar. Relax and notice which movement you want to repeat.',
        'Add a second favorite. Alternate the two with pauses, staying within a comfortable range.',
      ],
      snag: [
        'A movement feels uncomfortable.',
        'Stop that movement. Rest or choose a different, familiar one that feels easy.',
      ],
      twist: 'Try your favorite stretches to a slow piece of music.',
      project: 'Make a short sequence of your favorite movements that works in a small space.',
    },
  ],
  [
    {
      label: 'Read for pleasure',
      hint: /\b(?:read(?:ing)?|books?|novels?|literature)\b/,
      gentle: 'Reread one favorite sentence.',
      playful: 'Sample the first paragraph of a different book.',
      prompt: 'Leave your book open to the next page.',
      practice: 'reading for pleasure',
      next: 'Read from your bookmark until your time is up. Leave yourself one question the next page might answer.',
      projectTitle: 'A shelf of favorites',
      why: 'There’s a pocket of your day where you get to go somewhere else.',
      tiny: 'Read one paragraph and mark the next line.',
      first: 'Find a line that pulls you in',
      steps: [
        'Open a book you already have or a free sample. Read the first page with one question in mind. What might happen next?',
        'Follow the part that makes you curious. Pause at a line you want to come back to and mark your spot.',
      ],
      snag: [
        'You keep rereading the same line.',
        'Read the next few lines aloud. If the story still feels flat, try a different opening.',
      ],
      twist: 'Try the opening page of a book outside your usual genre.',
      project:
        'Make a tiny reading shelf. Collect the titles of three things you enjoyed and one sentence about each.',
    },
    {
      label: 'Learn a language',
      hint: /\b(?:languages?|spanish|french|german|italian|portuguese|english|korean|japanese|chinese|mandarin|arabic|hindi|duolingo)\b/,
      gentle: 'Listen to a phrase you already know and say it once.',
      playful: 'Learn the name of a favorite food and say it aloud.',
      prompt: 'Put a greeting in your new language on a sticky note.',
      practice: 'practicing a new language',
      next: 'Start with the greeting you learned. Add one line you could use to introduce yourself and try both from memory.',
      projectTitle: 'Your first conversation',
      why: 'A few useful words can turn an everyday encounter into a conversation.',
      tiny: 'Say one greeting from memory, then check it.',
      first: 'Rehearse a first hello',
      steps: [
        'Choose one useful greeting from a lesson, dictionary or translation tool. Listen once, then say it back.',
        'Look away and greet an imaginary visitor. Check what you said, repeat and add a reply when you’re ready.',
      ],
      snag: [
        'The phrase disappears as soon as you look away.',
        'Say just the first word from memory. Add one word each time.',
      ],
      twist: 'Describe an object on your desk with a word you just learned.',
      project:
        'Build a short conversation you could actually use. Practice both sides of an introduction, a request and a thank-you.',
    },
    {
      label: 'Explore a new subject',
      hint: /\b(?:curiosity|curious|research|science|history|coding|programming)\b/,
      gentle: 'Read one sentence from a topic you already enjoy.',
      playful: 'Find one surprising fact about an object in the room.',
      prompt: 'Write the next question on a card.',
      practice: 'exploring a new subject',
      next: 'Take one question your first answer raised. Look for a second explanation and compare the examples.',
      projectTitle: 'A beginner’s guide',
      why: 'One good question gives your curiosity somewhere to go.',
      tiny: 'Read a paragraph about a question you have and explain one idea aloud.',
      first: 'Answer one question in your own words',
      steps: [
        'Ask one question that starts with “How does…?” Read a short explanation in a book or reference article.',
        'Close the source and teach the idea aloud. Open it again to check one detail you were unsure about.',
      ],
      snag: [
        'The explanation is full of unfamiliar words.',
        'Pick one word and find an example of it in everyday life.',
      ],
      twist: 'Draw a diagram of an idea you’ve only read about.',
      project: 'Turn a handful of related questions into a pocket guide you could give a beginner.',
    },
  ],
  [
    {
      label: 'Sketch everyday objects',
      hint: /\b(?:sketch(?:es|ing)?|draw(?:ing)?|paint(?:ing)?|illustration)\b/,
      gentle: 'Draw a single line that follows the shape of your hand.',
      playful: 'Draw your shoe with your other hand.',
      prompt: 'Leave a pencil across a blank page.',
      practice: 'sketching everyday objects',
      next: 'Draw the same mug from a new angle. Look for one shape that changed and one that stayed the same.',
      projectTitle: 'One object in three lights',
      why: 'Drawing gives you a reason to look twice at things you see every day.',
      tiny: 'Draw the outline of one object without lifting your pen.',
      first: 'Draw the space inside a mug handle',
      steps: [
        'On scrap paper, draw the shape of the empty space inside a mug handle. Add the outer edge of the handle.',
        'Build the mug around it with a wide oval and two sides. Try a different angle or add the shadow.',
      ],
      snag: [
        'You keep erasing the first line.',
        'Leave it there. Start a second sketch beside it and make that one smaller.',
      ],
      twist: 'Draw an object with your eyes on the object the whole time.',
      project: 'Make a set of three sketches of the same object in different light. Put them side by side.',
    },
    {
      label: 'Write short stories',
      hint: /\b(?:writ(?:e|ing)|stories|storytelling|poems?|poetry)\b/,
      gentle: 'Dictate one sentence into a private note.',
      playful: 'Write a single line from the point of view of a lost key.',
      prompt: 'Jot the first words of your next sentence on a card.',
      practice: 'writing short stories',
      next: 'Return to the last choice your character made. Give that choice one unexpected consequence.',
      projectTitle: 'A story with an ending',
      why: 'A few lines are enough to spend time in a world of your own.',
      tiny: 'Write one line of dialogue that reveals a secret.',
      first: 'Give a character the wrong key',
      steps: [
        'Write a scene where someone tries a key and the wrong door opens. Describe the first sound they hear.',
        'Have them make a choice. Follow what happens next, leaving yourself a clue about the next scene.',
      ],
      snag: [
        'You’re stuck on the perfect opening.',
        'Begin with someone saying “That was supposed to be locked.” Keep writing from there.',
      ],
      twist: 'Tell the same scene from the other side of the door.',
      project:
        'Pick a favorite fragment. Give it an ending, read it aloud and trim a line that slows the story down.',
    },
    {
      label: 'Take better photos',
      hint: /\b(?:photos?|photography|pictures?|camera)\b/,
      gentle: 'Take one picture from where you’re sitting.',
      playful: 'Take a close-up so tight that the subject becomes a puzzle.',
      prompt: 'Put the camera shortcut on your first screen.',
      practice: 'practicing photography',
      next: 'Keep your favorite angle from the last session. Try another object and notice what changes about the light.',
      projectTitle: 'A story in three photos',
      why: 'Small changes in where you stand can make an ordinary scene worth keeping.',
      tiny: 'Take two photos of the same thing from different heights.',
      first: 'Photograph one object three ways',
      steps: [
        'Choose an object near a window. Take a photo at eye level, one from above and one close enough to fill the frame.',
        'Compare the edges. Move to leave out one distraction and try the strongest angle again.',
      ],
      snag: [
        'The image looks too dark.',
        'Turn so the window is beside the object and compare the new shot.',
      ],
      twist: 'Choose a single color and look for it in unexpected places.',
      project:
        'Tell a short story with a wide shot, a close-up and a final image that changes how the first two feel.',
    },
  ],
  [
    {
      label: 'Catch up with friends',
      hint: /\b(?:friends?|friendships?|reconnect|socialize|catch up)\b/,
      gentle: 'Reply to one message with a few words.',
      playful: 'Send a friend a song that reminds you of them.',
      prompt: 'Write one friend’s initials on a private reminder.',
      practice: 'catching up with friends',
      next: 'Follow up on something a friend mentioned. If you’re waiting for a reply, write a note to someone else.',
      projectTitle: 'A ritual to share',
      why: 'Following up on a small detail can help a friendship feel close between visits.',
      tiny: 'Send a friend one line about something that reminded you of them.',
      first: 'Pick up an old conversation',
      steps: [
        'Think of a friend you miss and one detail from your last conversation. Write “I remembered you had ___ coming up. How did it go?”',
        'Add a small update of your own. Send it when you’re ready and use any spare time to think of a way to catch up.',
      ],
      snag: [
        'It feels awkward after a long gap.',
        'Lead with a specific memory. Try “I passed our old spot today and thought of you.”',
      ],
      twist: 'Try a short voice note in place of your usual text.',
      project: 'Find a ritual to share with a friend, like swapping a song or a photo from your week.',
    },
    {
      label: 'Save family stories',
      hint: /\b(?:family history|family stories|ancestors|ancestry|memories|genealogy)\b/,
      gentle: 'Record a few words about a familiar family saying.',
      playful: 'Describe a family tradition from a child’s point of view.',
      prompt: 'Set a favorite photo somewhere you’ll see it.',
      practice: 'recording family stories',
      next: 'Add a memory from the same time or place. Look for a person, object or phrase that connects the two stories.',
      projectTitle: 'A family collection',
      why: 'The everyday details behind a memory are often the easiest to lose.',
      tiny: 'Write one sentence about a family moment you can still picture.',
      first: 'Put a story behind a photo',
      steps: [
        'Choose a family picture or a vivid memory. Write who was there and what happened just before the scene.',
        'Add a sound, a smell or something someone said. Mark any gaps you want to ask about later.',
      ],
      snag: [
        'You can’t remember a date or name.',
        'Leave a blank and describe the room or the weather instead.',
      ],
      twist: 'Start with a recipe and write about the person who made it.',
      project:
        'Gather a few stories around one place. Add a short introduction and ask before sharing anyone else’s memories.',
    },
    {
      label: 'Send thank-you notes',
      hint: /\b(?:thank(?:s|ful)?|gratitude|grateful|appreciation)\b/,
      gentle: 'Write a one-line thank-you in the notes on your phone.',
      playful: 'Send a short voice note about one small kindness.',
      prompt: 'Put a blank card and a pen together.',
      practice: 'writing thank-you notes',
      next: 'Think of someone whose help changed your week. Tell them about a moment when you felt the difference.',
      projectTitle: 'Kindness that lasted',
      why: 'A specific thank-you lets someone see a difference they made.',
      tiny: 'Write one sentence thanking someone for a particular kindness.',
      first: 'Describe one small kindness',
      steps: [
        'Think of someone who made your day easier. Start a note with “When you ___, it meant I could ___.”',
        'Add one detail they might have missed. Read it aloud, make it sound like you and send it when the time feels right.',
      ],
      snag: [
        'The note feels too formal.',
        'Say what you’d tell the person over coffee and write down those exact words.',
      ],
      twist: 'Thank someone for a small habit they might take for granted.',
      project: 'Look back over the year and write to people whose help still matters months later.',
    },
  ],
  [
    {
      label: 'Keep a journal',
      hint: /\b(?:journals?|journaling|journalling|diary|reflect(?:ion)?)\b/,
      gentle: 'Write three words about your day.',
      playful: 'Describe today as a headline and a one-line news story.',
      prompt: 'Leave your journal open to a blank page.',
      practice: 'writing in a journal',
      next: 'Reread your last line. Begin today’s entry with one thing that has changed since then.',
      projectTitle: 'A theme in your entries',
      why: 'A page of ordinary details can bring a whole day back to you later.',
      tiny: 'Finish the sentence “Today I noticed…”',
      first: 'Save one moment from today',
      steps: [
        'Start with “Today I noticed…” and describe a moment as if you were pointing it out to a friend.',
        'Add one detail you heard or saw. Keep writing about why it stayed with you.',
      ],
      snag: [
        'You don’t know what to write.',
        'List three things within reach. Pick one and write how it got there.',
      ],
      twist: 'Write today’s entry as a postcard to your future self.',
      project: 'Reread a few entries and give each a title. Follow a recurring theme in your next entries.',
    },
    {
      label: 'Meditate',
      hint: /\b(?:meditat(?:e|ion|ing)|mindful(?:ness)?|more present|be present)\b/,
      gentle: 'Listen for the quietest sound you can hear right now.',
      playful: 'Follow a sound from its start to the moment it disappears.',
      prompt: 'Put a small reminder on the seat you use.',
      practice: 'meditating',
      next: 'Choose a steady sound to return to. Notice if you can hear anything quieter behind it.',
      projectTitle: 'A place to practice',
      why: 'You can make a little space in the day to notice what’s here.',
      tiny: 'Pause and listen to one sound until it fades.',
      first: 'Follow one sound',
      steps: [
        'Settle somewhere comfortable. Notice the nearest sound, then listen for one farther away.',
        'Choose one sound to follow. When your attention moves, notice where it went and gently return to listening.',
      ],
      snag: [
        'You’re wondering if you’re doing it right.',
        'Name one sound quietly to yourself and listen for a change in it.',
      ],
      twist: 'Try paying attention to the feeling of your feet meeting the floor.',
      project: 'Try the same practice in three everyday places and choose the one you’d like to return to.',
    },
    {
      label: 'Take a screen break',
      hint: /\b(?:screens?|phone|scroll(?:ing)?|unplug|social media)\b/,
      gentle: 'Look away from the screen and rest your eyes on a distant object.',
      playful: 'Put your phone down and doodle a face on scrap paper.',
      prompt: 'Leave a pencil and paper where you usually put your phone.',
      practice: 'taking a screen break',
      next: 'Put your screen out of reach. Find one detail you missed in the view last time and follow it for a while.',
      projectTitle: 'A collection of breaks',
      why: 'A little time away from a feed leaves room for your own thoughts.',
      tiny: 'Put the screen down and name three colors around you.',
      first: 'Take in the view',
      steps: [
        'Put your screen out of reach. Look out a window or around the room and find one thing that moves.',
        'Notice a color, a pattern and a shadow. Watch for what changes while you’re looking.',
      ],
      snag: [
        'You reach for your phone out of habit.',
        'Give your hands something else to do, like doodling on a scrap of paper.',
      ],
      twist: 'Make something with your hands during your next break.',
      project:
        'Build a small collection of screen-free favorites. Try something quiet, something playful and something outdoors.',
    },
  ],
  [
    {
      label: 'Track my spending',
      hint: /\b(?:money|savings?|finances?|budget(?:ing)?|expenses?|spending)\b/,
      gentle: 'Give one recent purchase a category in your private notes.',
      playful: 'Write a one-line review of the last thing you bought.',
      prompt: 'Keep a receipt beside your private spending log.',
      practice: 'tracking spending',
      next: 'Add a recent purchase to your private notes. Compare it with a similar one and notice what changed.',
      projectTitle: 'A two-week comparison',
      why: 'Seeing where the small amounts go can help you understand your habits.',
      tiny: 'Record one purchase and what it was for in a private note.',
      first: 'Trace a recent purchase',
      steps: [
        'In a private note, write the date, amount and purpose of a recent purchase. A receipt or your memory is enough.',
        'Add any other purchases you remember and group similar ones. Notice which group surprises you.',
      ],
      snag: [
        'You can’t find a receipt.',
        'Use an estimate, mark it as approximate and move on to the next item.',
      ],
      twist: 'Add a word about what prompted each purchase, like convenience or a celebration.',
      project:
        'Compare the same category across two different weeks. Write down one pattern you want to understand better.',
    },
    {
      label: 'Build my portfolio',
      hint: /\b(?:portfolio|resume|job search|cv)\b/,
      gentle: 'Give an existing piece of work a short, descriptive title.',
      playful: 'Write an intriguing headline for one project.',
      prompt: 'Leave the project you want to work on bookmarked.',
      practice: 'building a portfolio',
      next: 'Read the project description as a stranger would. Replace one vague claim with a concrete example.',
      projectTitle: 'Two strengths side by side',
      why: 'A few clear examples can make it easier to show how you work.',
      tiny: 'Write one sentence about a problem you helped solve.',
      first: 'Tell the story of one decision',
      steps: [
        'Pick a project you can discuss publicly. Describe what someone needed and one choice you made to help.',
        'Write what changed. Pair it with an example you can share, then underline the part that best shows your contribution.',
      ],
      snag: [
        'The project feels too big to summarize.',
        'Zoom in on a single before-and-after moment and write one line about each side.',
      ],
      twist: 'Explain your project as if you were speaking to someone outside your field.',
      project:
        'Collect two examples that show different strengths. Give each a short title that describes what changed.',
    },
    {
      label: 'Practice presenting',
      hint: /\b(?:presenting|presentations?|speech(?:es)?|public speaking|speak in public)\b/,
      gentle: 'Say the main point in a single sentence.',
      playful: 'Explain your topic aloud in six words.',
      prompt: 'Put a cue card with your opening words in sight.',
      practice: 'practicing a presentation',
      next: 'Give your talk from memory. Notice where you pause to find the words and try saying that part more simply.',
      projectTitle: 'Two takes of one talk',
      why: 'Trying an idea out loud can show you which words make it easy to follow.',
      tiny: 'Say the opening line of your talk aloud.',
      first: 'Give a one-minute talk',
      steps: [
        'Choose something you know well. Say the main point aloud, give one concrete example and explain why it matters.',
        'Repeat the short talk. Try a pause before the key sentence and listen for the difference.',
      ],
      snag: [
        'You lose your place halfway through.',
        'Write three cue words on a card and glance at them between ideas.',
      ],
      twist: 'Try opening your talk with a question your listener might ask.',
      project:
        'Record a short explanation for yourself. Listen once for clarity, revise one line and record a second take.',
    },
  ],
];

// A more specific match wins over a broad topic. These are optional shortcuts
// only, so the compiler always preserves the user's own wording.
export function suggestActivities(text: string): string[] {
  const query = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!query) return [];
  const matches = quickActivities.flat().filter((a) => a.hint?.test(query));
  if (matches.length) return matches.slice(0, 3).map((a) => a.label);

  const topic = [
    /\b(?:move|moving|active|exercise|exercising|fit|fitness|workouts?|work out|gym|run|running|cardio)\b/,
    /\b(?:learn|learning|study|studying|knowledge|education)\b/,
    /\b(?:make something|create|creative|creativity|arts?|artistic|hobbies|hobby|crafts?)\b/,
    /\b(?:connect|connection|family|relationships?|social|people|community)\b/,
    /\b(?:calm|peace|stress|relax|rest|quiet|focus)\b/,
    /\b(?:work|career|job|professional|business)\b/,
  ].findIndex((pattern) => pattern.test(query));
  return quickActivities[topic]?.map((a) => a.label) ?? [];
}

function customActivity(label: string): Activity {
  return {
    label,
    practice: `on “${label}”`,
    next: `Pick up where you stopped last time with “${label}”. Start with the part you most enjoyed.`,
    projectTitle: 'A project of your own',
    why: 'A regular spot in your week gives you time to find out what you enjoy about this.',
    tiny: `Spend two minutes on the easiest part of “${label}”.`,
    gentle: `Do one familiar part of “${label}” at half speed, then pause.`,
    playful: `Try “${label}” in a different spot for two minutes.`,
    prompt: `Write “${label}” on a reminder card.`,
    first: 'Try the smallest useful piece',
    steps: [
      `Pick one part of “${label}” you can actually do with what’s within reach. Start with a single repetition or rough first pass.`,
      'Keep going at a comfortable pace. Near the end, notice the exact place you’d like to start next time.',
    ],
    snag: [
      'You’re spending your time deciding how to begin.',
      'Choose a version you could show a friend in a minute. Try that first.',
    ],
    twist:
      'Try changing just the setting, the order or the material. See which version you’d like to repeat.',
    project: `Pick one thing you’d like to be able to show for “${label}”. Use your usual sessions to make a first pass and refine it.`,
  };
}

function recovery({ obstacle, cue, minutes }: QuickInput, idea: Activity) {
  switch (obstacle) {
    case 'Too little time':
      return {
        minimumVersion: idea.tiny,
        obstaclePlan: `If you lose your ${minutes}-minute window, use the next gap between tasks. Leave your next session its usual length.`,
      };
    case 'Low energy':
      return {
        minimumVersion: idea.gentle,
        obstaclePlan:
          'If you’re running on empty, stop after this one step. Next time, try an earlier moment in your day.',
      };
    case 'I forget':
      return {
        minimumVersion: idea.tiny,
        obstaclePlan: `If you miss “${cue.trim()}”, start when you remember. ${idea.prompt}`,
      };
    default:
      return {
        minimumVersion: idea.playful,
        obstaclePlan: `If the routine gets stale, change one thing. Keep the same ${minutes}-minute slot and try the version that sounds more fun.`,
      };
  }
}

function yearStages(
  idea: Activity,
  cue: string,
  minutes: number,
  minimumVersion: string,
  target: string,
): YearStage[] {
  return [
    {
      throughMonth: 1,
      title: 'Find your rhythm',
      detail: `Use “${cue}” as your starting signal. Notice which days leave you room for the full ${minutes} minutes.`,
      check: 'Which days made it easiest to fit in your sessions?',
      nextAttempt: idea.next,
      adjustment:
        'Try a cue that happens even on your busiest day. Test it once before changing anything else.',
    },
    {
      throughMonth: 3,
      title: 'Try a twist',
      detail: idea.twist,
      check: 'Did the new version make you want to come back?',
      nextAttempt:
        'Try the variation once. Compare how you feel afterward with how you feel after a regular session.',
      adjustment:
        'Go back to the version you most enjoyed. Change just one detail when you feel curious again.',
    },
    {
      throughMonth: 6,
      title: idea.projectTitle,
      detail: idea.project,
      check: 'What can you show or describe now that you couldn’t when you began?',
      nextAttempt: `Give the next piece of your project ${minutes} minutes. Pick up right where you left off.`,
      adjustment: 'Choose just one piece of the project you can finish in a single session.',
    },
    {
      throughMonth: 9,
      title: 'Make it easy to come back',
      detail: `Try a reminder you’ll see before it’s time to start. ${idea.prompt}`,
      check: 'What helped you start again after a busy spell?',
      nextAttempt: minimumVersion,
      adjustment: 'Pick one thing that delayed you last time. Have it ready before your next session.',
    },
    {
      throughMonth: 12,
      title: 'Keep the best parts',
      detail:
        'Look back at your weeks and repeat the version that felt most like you. Decide what earns a spot in next year’s routine.',
      check: `Did you reach ${target} at your pace? What are you proud of?`,
      nextAttempt: `Spend ${minutes} minutes revisiting your favorite session of the year.`,
      adjustment:
        'Return to the first session and see how it feels now. Notice one thing that comes more easily.',
    },
  ];
}

const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function schedule({ startDate, days, weekdays }: QuickInput) {
  if (days === 7) return { first: startDate, when: 'every day', short: 'Every day' };
  if (!weekdays) {
    const frequency = days === 1 ? 'once a week' : `${days} days a week`;
    return { first: startDate, when: frequency, short: frequency };
  }
  const startDay = new Date(`${startDate}T00:00:00Z`).getUTCDay();
  const offset = Math.min(...weekdays.map((d) => (d - startDay + 7) % 7));
  const names = [1, 2, 3, 4, 5, 6, 0].filter((d) => weekdays.includes(d)).map((d) => dayNames[d]);
  const list = new Intl.ListFormat('en-US', { type: 'conjunction' });
  return {
    first: addDays(startDate, offset),
    when: 'on ' + list.format(names.map((name) => name + 's')),
    short: names.map((name) => name.slice(0, 3)).join(', '),
  };
}

export function buildQuickPlan(input: QuickInput): { plan: ResolutionPlan; intake: Intake } {
  if (!isQuickInput(input)) throw new RangeError('Choose a valid activity, schedule and start date.');
  const { minutes, days, obstacle, startDate } = input;
  const activity = input.activity.trim();
  const cue = input.cue.trim();
  const match = quickActivities.flat().find((a) => a.label.toLowerCase() === activity.toLowerCase());
  const idea = match ?? customActivity(activity);
  const why = input.reason?.trim() || idea.why;
  const minutesPerWeek = minutes * days;
  const timing = schedule(input);
  const weeks = input.weeks ?? ACTIVE_WEEKS;
  const target = weeks + (weeks === 1 ? ' week' : ' weeks');
  const slack =
    weeks === 52 ? '' : ', with room for ' + (52 - weeks) + (weeks === 51 ? ' week off' : ' weeks off');
  const commitment = `spend ${minutes} minutes ${idea.practice}`;
  const successMeasure = `Log each day you reach ${minutes} minutes. Aim for ${target} at your pace${slack}.`;
  const { minimumVersion: suggestion, obstaclePlan } = recovery(input, idea);
  const minimumVersion = input.tiny?.trim() || suggestion;
  const [signal, change] = idea.snag;
  return {
    intake: {
      goal: activity,
      motivation: why,
      success: successMeasure,
      baseline: cue,
      obstacle,
      minutesPerWeek,
      startDate,
    },
    plan: {
      title: activity,
      resolution: `${cue} ${timing.when}, I’ll ${commitment}. My goal is ${target} in a year.`,
      goal: { kind: 'weeks', activity, minutes, sessions: days, count: weeks },
      why,
      successMeasure,
      firstWeek: [
        {
          kind: 'practice',
          title: idea.first,
          detail: `${cue} on ${formatDate(timing.first, true)}, give yourself ${minutes} minutes to try this. ${
            days === 1
              ? 'One session covers your first week.'
              : `Repeat on ${days - 1} more ${days === 2 ? 'day' : 'days'} this week.`
          }`,
          minutes,
        },
      ],
      firstSession: {
        steps: [...idea.steps],
        doneWhen: `You’ve spent ${minutes} minutes ${idea.practice}.`,
        adjustIf: { signal, change },
      },
      weeklyRoutine: [
        { action: activity, frequency: `${cue} · ${timing.short} · ${minutes} min`, minutesPerWeek },
      ],
      minimumVersion,
      obstaclePlan,
      milestones: [],
      yearPath: { stages: yearStages(idea, cue, minutes, minimumVersion, target) },
      reflection: 'Which part would I do again even if I weren’t keeping track?',
      encouragement:
        'You can take a week off and pick up where you left off. Every week you’ve earned stays yours.',
      companion: { accepted: true },
    },
  };
}
