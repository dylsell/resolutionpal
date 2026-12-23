// Short, verbatim excerpts of answers. Never treat a suggested option the
// visitor didn't pick (or an app-authored question) as a fact about them.
export type Focus = {
  kind: 'activity' | 'skill' | 'work_skill';
  subject: string | null;
  role: string | null;
  application: string | null;
  reason: string | null;
};
type Evidence = { answer?: string; source?: string; dimension?: string };
const clean = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
const broad = new Set(
  [
    'a an the my me our i m am d like want would to this that at on in of with for and or it can could should have into how you',
    'learn learning develop development build building improve improving become get started use using apply applying do doing make making',
    'better new more real useful practical relevant professional career job jobs workplace work working skills skill project projects role roles',
    'something things some stuff someone anything different ability abilities course courses topic industry office company organization place',
    'field general related task tasks training personal think really rather challenge later life class practice sessions session basics study studies',
    'case cases actual small one thing day everyday daily hands help helps starting way just very know unsure sure yet decide no idea not don t',
    'any pick choose pal whatever surprise',
  ]
    .join(' ')
    .split(' '),
);
export function specific(value: string | null | undefined) {
  if (
    !value ||
    /^(?:n\/?a|idk|none|nope|unsure|i don.t know|not sure|no idea|something else|you decide|surprise me|skip|anything|other|help me choose|a kit|a small model|a beginner kit|a template)$/i.test(
      value.trim(),
    )
  )
    return false;
  return clean(value)
    .split(' ')
    .some((w) => w && !broad.has(w));
}

export function hasEvidence(answers: Evidence[], phrase: string) {
  const needle = clean(phrase);
  return (
    !!needle &&
    answers.some(
      (t, i) =>
        (i > 0 || t.source === 'written') &&
        t.answer &&
        (' ' + clean(t.answer) + ' ').includes(' ' + needle + ' '),
    )
  );
}

export function focusKind(answers: Evidence[], claimed: Focus['kind']): Focus['kind'] {
  // "Work & money" could also mean budgeting. "After work" is only a cue.
  const text = clean(
    answers
      .filter((t, i) => i > 0 || t.source === 'written')
      .map((t) => t.answer)
      .join(' '),
  );
  const learning = /\b(?:skills?|learn|learning|master|upskill|get better at|improve my)\b/.test(text);
  const job =
    /\b(?:at work|in my role|workplace|my career|my (?:day |next |new )?job|on the job|for work|professional skills?|work skills?|career skills?|job skills?)\b/.test(
      text,
    );
  if (
    claimed === 'work_skill' ||
    answers.some((t) => t.dimension === 'role') ||
    (job && (learning || claimed === 'skill')) ||
    /\b(?:use|apply|learn|improve) (?:it )?(?:at work|on the job|for work|in my role)\b/.test(text)
  )
    return 'work_skill';
  if (
    claimed === 'skill' ||
    answers.some((t) => t.dimension === 'skill') ||
    /\b(?:a |one |new |practical |useful )skills?\b/.test(text)
  )
    return 'skill';
  return 'activity';
}

export function focusGap(f: Focus, answers: Evidence[]) {
  const kind = focusKind(answers, f.kind);
  const valid = (v: string | null) => !!v && specific(v) && hasEvidence(answers, v);
  if (
    kind === 'work_skill' &&
    (!valid(f.role) ||
      clean(f.role!) === clean(f.subject ?? '') ||
      clean(f.role!) === clean(f.application ?? ''))
  )
    return 'role';
  if (!valid(f.subject)) return kind === 'activity' ? 'outcome' : 'skill';
  if (kind !== 'activity' && (!valid(f.application) || clean(f.application!) === clean(f.subject!)))
    return 'application';
  if (
    !f.reason ||
    !hasEvidence(answers, f.reason) ||
    clean(f.reason) === clean(f.subject!) ||
    (kind !== 'activity' && !specific(f.reason))
  )
    return 'personal_value';
}

// Ignore generic glue when checking whether a proposed result uses their
// actual subject. A short stem allows plurals and common changes of tense.
export function mentions(text: string, phrase: string | null) {
  if (!phrase) return false;
  const words = clean(text).split(' ');
  return clean(phrase)
    .split(' ')
    .filter((w) => w && !broad.has(w))
    .some((w) =>
      words.some(
        (word) => word === w || (word.length >= 5 && w.length >= 5 && word.slice(0, 5) === w.slice(0, 5)),
      ),
    );
}
