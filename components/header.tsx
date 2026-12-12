import Link from 'next/link';
import { ArrowUpRight, BookOpen, CircleHelp } from 'lucide-react';
import { Toy } from './pal';
export function Header({ minimal = false, resume = false }: { minimal?: boolean; resume?: boolean }) {
  return (
    <header className="mast no-print">
      <div className="mast-inner">
        <Link href="/" className="signature" aria-label="Resolution Pal home">
          <Toy name="hat" />
          Resolution<span>Pal</span>
        </Link>
        {minimal ? (
          <Link href="/privacy" className="privacy-link">
            Privacy
          </Link>
        ) : (
          <nav aria-label="Main navigation">
            <a href="#how-it-works" className="how-link">
              <CircleHelp size={18} />
              How it works
            </a>
            <Link href={resume ? '/plan' : '/start'} className="mast-action">
              {resume ? (
                <>
                  <BookOpen size={18} />
                  My plan
                </>
              ) : (
                <>
                  Get started <ArrowUpRight size={18} strokeWidth={2.6} />
                </>
              )}
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
export function Footer() {
  return (
    <footer className="site-footer">
      <Link href="/" className="footer-brand">
        Resolution Pal
      </Link>
      <p>Made for fresh starts, any day of the year.</p>
      <div>
        <Link href="/privacy">Privacy</Link>
        <span>Made by Dylan</span>
      </div>
    </footer>
  );
}
