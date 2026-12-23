'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { track } from '@/lib/client';
import { resetJourney, watchJourneyReset } from '@/lib/journey';
import s from './header.module.css';

export function StartOver() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(watchJourneyReset, []);

  function restart() {
    if (!resetJourney()) {
      setFailed(true);
      return;
    }
    track('clear');
    window.location.replace('/start');
  }

  return (
    <>
      <button
        type="button"
        className={s.reset}
        aria-haspopup="dialog"
        onClick={() => {
          setFailed(false);
          dialog.current?.showModal();
        }}
      >
        <RotateCcw size={16} aria-hidden />
        Start over
      </button>
      <dialog
        ref={dialog}
        className={s.dialog}
        aria-labelledby="reset-title"
        aria-describedby="reset-details"
      >
        <h2 id="reset-title">Start over with Pal?</h2>
        <p id="reset-details">
          This erases your answers, drafts, plan and progress across all tabs in this browser. A fresh
          interview opens here. Downloads and calendar reminders stay where they are.
        </p>
        {failed && <p role="alert">This browser couldn’t erase your plan. Check your storage settings.</p>}
        <div className={s.choices}>
          <button type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="button" onClick={restart}>
            Erase and start over
          </button>
        </div>
      </dialog>
    </>
  );
}
