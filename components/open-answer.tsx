import { ArrowRight } from 'lucide-react';
import type { Turn } from '@/lib/workshop';
import type { QuestionDimension } from '@/lib/quiz';

const hints: Partial<Record<QuestionDimension, string>> = {
  role: 'Your role or what you do most days',
  application: 'One task you’d like to do better',
  skill: 'A skill, technique or tool',
  enjoyment: 'What sounds fun to you?',
  personal_value: 'What would change for you?',
  resources: 'What you have or need',
  cue: 'e.g. Right after I drop the kids off',
  setting: 'Where this could fit',
  commitment: 'What does your plan need to fit around?',
  budget: 'e.g. Free, €20 a month or $50 total',
  friction: 'What usually gets in the way?',
  method: 'A detail that would help',
};

export default function OpenAnswer({
  turn,
  busy,
  submit,
  onError,
}: {
  turn: Turn;
  busy: boolean;
  submit: (value: string) => void;
  onError: (message: string) => void;
}) {
  const hint = turn.dimension ? (hints[turn.dimension] ?? 'A few words are enough') : 'What’s on your mind?';
  return (
    <div className="own open-answer">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get('answer') ?? '')
            .replace(/\s+/gu, ' ')
            .trim();
          if (!value) {
            onError('Add a few words or tap an idea below.');
            return;
          }
          submit(value);
        }}
      >
        <textarea
          name="answer"
          rows={2}
          aria-label="My own answer"
          aria-describedby="answer-hint"
          maxLength={240}
          required
          enterKeyHint="next"
          placeholder={hint}
          defaultValue={turn.source === 'written' ? turn.answer : ''}
          disabled={busy}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button type="submit" aria-label="Use my answer" disabled={busy}>
          <ArrowRight size={21} />
        </button>
      </form>
      <small id="answer-hint">
        {turn.dimension === 'role'
          ? 'Just the work you do. Leave out names and employers.'
          : turn.dimension === 'budget'
            ? 'If you have a limit, include the currency and how often.'
            : 'A few words will do. Skip private details.'}
      </small>
      <span className="tap-divider">Or tap an idea</span>
    </div>
  );
}
