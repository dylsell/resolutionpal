import { useState } from 'react';
import type { ResolutionPlan } from '@/lib/types';
import { Arrow, Clock } from './icons';

export default function FirstWeekCheckpoint({ plan, onToggleSmaller }: {
  plan: ResolutionPlan;
  onToggleSmaller: () => void;
}) {
  const { completed = [], smallerTried = false } = plan.firstWeekProgress ?? {};
  const [showSmaller, setShowSmaller] = useState(smallerTried);
  const nextIndex = plan.firstWeek.findIndex((_, index) => !completed.includes(index));
  const next = plan.firstWeek[nextIndex];
  const instruction = next?.detail.trim();

  return (
    <section className="first-week-checkpoint no-print" aria-labelledby="checkpoint-title">
      <div className="checkpoint-top">
        <div role="status">
          <h2 id="checkpoint-title">{next ? 'Your next step' : 'First week complete'}</h2>
          {next ? (
            <>
              <p className="checkpoint-next-step">
                <strong>{next.title}</strong>
                <span className="time-badge"><Clock size={13} />{next.minutes} min</span>
              </p>
              {instruction && instruction !== next.title.trim() && (
                <p className="checkpoint-instruction">{instruction}</p>
              )}
            </>
          ) : <p>You marked all your first-week steps done.</p>}
        </div>
        {next && <a className="button button-primary" href={'#first-week-action-' + (nextIndex + 1)}>Go to this step <Arrow size={16} /></a>}
      </div>
      {next && (
        <>
          <button className="text-button checkpoint-smaller" type="button" aria-controls="checkpoint-smaller-panel"
            aria-expanded={showSmaller} onClick={() => setShowSmaller(open => !open)}>
            {smallerTried ? 'Smaller version tried' : 'Need a smaller start?'}
          </button>
          <div id="checkpoint-smaller-panel" className="checkpoint-smaller-panel" hidden={!showSmaller}>
            <p><strong>Try this smaller version</strong> {plan.minimumVersion}</p>
            <p><strong>How to get back on track</strong> {plan.obstaclePlan}</p>
            <button className="button button-outline" type="button" onClick={onToggleSmaller}>
              {smallerTried ? 'Undo smaller attempt' : 'I tried this smaller version'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
