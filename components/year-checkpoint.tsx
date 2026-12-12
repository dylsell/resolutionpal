import { useRef } from 'react';
import { yearCheckpointDate } from '@/lib/calendar';
import { formatDate } from '@/lib/dates';
import type { YearCheckInOutcome, YearPath, YearProgress } from '@/lib/types';

type CheckInChange = { throughMonth: number; outcome: YearCheckInOutcome } | 'undo';

export default function YearCheckpoint({ path, progress, startDate, onCheckIn }: {
  path: YearPath;
  progress?: YearProgress;
  startDate: string;
  onCheckIn: (change: CheckInChange) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const checkIns = progress?.checkIns ?? [];
  const last = checkIns.at(-1);
  const isWorkingOnLast = !!last && last.outcome !== 'met';
  const stageIndex = isWorkingOnLast ? checkIns.length - 1 : checkIns.length;
  const stage = path.stages[stageIndex];
  const suggestion = stage && (isWorkingOnLast && last.outcome === 'change'
    ? stage.adjustment ?? 'Choose one smaller way to try the same idea in your next session.'
    : (isWorkingOnLast || stageIndex === 0) ? stage.nextAttempt ?? stage.detail : stage.detail);
  const date = stage && formatDate(yearCheckpointDate(startDate, stage.throughMonth), true);

  function choose(outcome: YearCheckInOutcome) {
    if (!stage) return;
    onCheckIn({ throughMonth: stage.throughMonth, outcome });
    if (outcome === 'met') heading.current?.focus();
  }

  return (
    <section className="year-checkpoint now-card no-print" aria-labelledby="year-checkpoint-title">
      <div className="now-card-context">
        <span>{stage ? 'Your next checkpoint' : 'Year in review'}</span>
        {date && <span>Check in {date}</span>}
      </div>
      <h2 id="year-checkpoint-title" ref={heading} tabIndex={-1}>{stage?.title ?? 'You reached the last checkpoint'}</h2>
      <div className="year-checkpoint-update" aria-live="polite">
        {stage ? (
          <>
            {isWorkingOnLast && <p className="year-checkpoint-choice">{last.outcome === 'change' ? 'A different approach' : 'Another try'}</p>}
            <p>{suggestion}</p>
          </>
        ) : <p>Look back at what you tried and choose one thing you’d like to carry forward.</p>}
      </div>
      {stage && (
        <details className="year-checkpoint-response" key={stage.throughMonth} open={isWorkingOnLast || undefined}>
          <summary>What happened?</summary>
          <p>{stage.check}</p>
          <div className="year-checkpoint-options" role="group" aria-label="Checkpoint outcome">
            <button type="button" className="button button-primary" onClick={() => choose('met')}>I reached it</button>
            <button type="button" className="button button-outline" aria-pressed={last?.outcome === 'retry'} onClick={() => choose('retry')}>Try again</button>
            <button type="button" className="button button-outline" aria-pressed={last?.outcome === 'change'} onClick={() => choose('change')}>Change approach</button>
          </div>
        </details>
      )}
      {last && <button type="button" className="text-button year-checkpoint-undo"
        onClick={() => { onCheckIn('undo'); heading.current?.focus(); }}>Undo latest check-in</button>}
    </section>
  );
}
