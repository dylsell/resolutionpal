import Link from 'next/link';
import { BookOpen, ShieldCheck, Sparkles } from 'lucide-react';
import { version } from '../package.json';
import { Toy } from './pal';
import { StartOver } from './start-over';
import s from './header.module.css';

const appVersion = `v${version.replace(/\.0$/, '')}`;

type HeaderProps = { minimal?: boolean; resume?: boolean; draft?: 'interview' | 'quick' };

export function Header({ minimal = false, resume = false, draft }: HeaderProps) {
  const canReset = minimal || resume || !!draft;
  return (
    <header className="mast no-print">
      <div className="mast-inner">
        <Link href="/" className="signature" aria-label={`Resolution Pal home, ${appVersion}`}>
          <Toy name="hat" />
          <span className="signature-wordmark">
            Resolution<span>Pal</span>
          </span>
        </Link>
        <nav aria-label="Main navigation" className={s.actions} data-saved={canReset}>
          {minimal ? (
            <Link href="/privacy" className="privacy-link" aria-label="Privacy">
              <ShieldCheck size={18} aria-hidden />
              <span>Privacy</span>
            </Link>
          ) : (
            <>
              <a href="#how-it-works" className="how-link">
                How it works
              </a>
              <a href="#examples" className="how-link">
                Example plans
              </a>
              <Link href={resume ? '/plan' : '/start'} className="mast-action">
                {resume ? (
                  <>
                    <BookOpen size={18} /> My plan
                  </>
                ) : (
                  <>
                    <Sparkles size={18} /> {draft === 'interview' ? 'Continue interview' : 'Start interview'}
                  </>
                )}
              </Link>
            </>
          )}
          {canReset && <StartOver />}
        </nav>
      </div>
    </header>
  );
}
export function Footer() {
  return (
    <footer className="site-footer">
      <Link href="/" className="footer-brand">
        Resolution Pal <small>{appVersion}</small>
      </Link>
      <p>Made for fresh starts, any day of the year.</p>
      <div>
        <Link href="/privacy">Privacy</Link>
        <span>Made by Dylan</span>
      </div>
    </footer>
  );
}
