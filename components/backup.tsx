'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, RotateCcw } from 'lucide-react';
import { formatDate, localDate } from '@/lib/dates';
import { newJourney, persistJourney } from '@/lib/journey';
import type { PlanBackup, PlanSnapshot } from '@/lib/backup';
import s from './backup.module.css';

export function Backup(snapshot: PlanSnapshot) {
  const [error, setError] = useState(false);
  async function download() {
    setError(false);
    try {
      const { createBackup } = await import('@/lib/backup');
      const data = createBackup(snapshot);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      link.download = 'resolution-pal-' + localDate() + '.json';
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
      }
    } catch {
      setError(true);
    }
  }

  return (
    <section className={s.backup + ' no-print'}>
      <div>
        <h2>Take your plan with you</h2>
        <p>
          Keep this unencrypted file private. It includes your plan, progress{snapshot.plan.context ? ' and selected interview answers' : ''}.
          Restore it on the home page.
        </p>
        {error && <p role="alert">Couldn’t create a backup. You can still copy or print your plan.</p>}
      </div>
      <button type="button" onClick={download}>
        <Download size={18} /> Download backup
      </button>
    </section>
  );
}

export function Restore() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [preview, setPreview] = useState<PlanBackup>();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!preview) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.parentElement?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [preview]);

  async function read(file: File) {
    setError('');
    setReading(true);
    try {
      const { MAX_BACKUP_BYTES, parseBackup } = await import('@/lib/backup');
      if (file.size > MAX_BACKUP_BYTES) {
        setError('That file is too large. Choose a Resolution Pal backup under 128 KB.');
        return;
      }
      setPreview(parseBackup(await file.text()));
    } catch {
      setError(
        'Couldn’t read this file. Choose a valid Resolution Pal backup (.json). Your saved data is unchanged.',
      );
    } finally {
      setReading(false);
    }
  }

  function restore() {
    if (!preview) return;
    const { plan, intake, quick } = preview;
    persistJourney({ ...newJourney(), plan, intake, quick });
    router.push('/plan');
  }

  return (
    <div id="restore" className={s.restore}>
      <input
        type="file"
        hidden
        ref={input}
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void read(file);
        }}
      />
      {!preview ? (
        <button type="button" ref={picker} disabled={reading} onClick={() => input.current?.click()}>
          <RotateCcw size={16} /> {reading ? 'Reading backup…' : 'Restore a backup'}
        </button>
      ) : (
        <section className={s.preview}>
          <h2 tabIndex={-1} ref={heading}>
            Restore “{preview.plan.title}”?
          </h2>
          <p>
            Start date · {formatDate(preview.intake.startDate)}
            <br />
            Backup date · {formatDate(localDate(new Date(preview.savedAt)))}
          </p>
          <p>This replaces any plan or draft in this browser. Only use a file you made yourself.</p>
          <div>
            <button
              type="button"
              onClick={() => {
                setPreview(undefined);
                requestAnimationFrame(() => picker.current?.focus());
              }}
            >
              Cancel
            </button>
            <button type="button" className={s.confirm} onClick={restore}>
              Replace and restore
            </button>
          </div>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
