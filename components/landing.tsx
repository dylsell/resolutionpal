'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { hasQuizDraft, readJourney } from '@/lib/journey';
import { track } from '@/lib/client';
import { objects, topics, type ObjectId } from '@/lib/workshop';
import { Header, Footer } from './header';
import { Toy, Pal } from './pal';

const examples: [ObjectId, string, string, string][] = [
  [
    'robot',
    'Build six things that move',
    'Start with a little wheeled robot. Try a different moving creation every two months, from a marble run to a hand-cranked puppet.',
    'Saturday, 20 min · Fit the wheels and test a straight roll.',
  ],
  [
    'book',
    'Find twelve stories I can’t put down',
    'Try a different short, witty sci-fi story each month. Start with All Systems Red by Martha Wells.',
    'After dinner, 10 min · Read a sample and see if the narrator makes you laugh.',
  ],
  [
    'heart',
    'Turn old photos into family stories',
    'Once a month, call someone about a favorite family picture. Save one memory in their words, with their permission.',
    'Sunday, 5 min · Send one photo and ask “What happened just after this?”',
  ],
];

export default function Landing() {
  const [resume, setResume] = useState<'draft' | 'plan' | null>(null);
  const [example, show] = useState(0);
  useEffect(() => {
    try {
      const saved = readJourney();
      if (saved?.plan) setResume('plan');
      else if (hasQuizDraft(saved)) setResume('draft');
      if (!sessionStorage.getItem('resolutionpal.visited')) {
        track('visit');
        sessionStorage.setItem('resolutionpal.visited', '1');
      }
    } catch {
      /* Browsers can deny storage. */
    }
  }, []);
  const [prop, title, why, move] = examples[example];
  const url = resume === 'plan' ? '/plan' : '/start';
  const label =
    resume === 'plan' ? 'Visit my plan' : resume ? 'Continue my resolution' : 'Make my resolution';
  return (
    <div className="home">
      <Header resume={resume === 'plan'} />
      <main id="main-content">
        <section className="welcome">
          <div className="hero-text">
            <span className="hello">
              <Sparkles size={17} fill="currentColor" />
              Meet your goal buddy
            </span>
            <h1>
              Make a resolution
              <br />
              you’ll <em>actually</em> love<span>.</span>
            </h1>
            <p>
              Hi, I’m Pal! Tell me a little about yourself and I’ll help you plan a year you can look forward
              to.
            </p>
            <Link className="magic" href={url}>
              {label}
              <ArrowRight strokeWidth={2.6} />
            </Link>
            <div className="perks">
              {['Free', 'No signup', 'Typing optional'].map((t) => (
                <span key={t}>
                  <Check size={16} strokeWidth={3.5} />
                  {t}
                </span>
              ))}
            </div>
          </div>
          <div className="desk-scene">
            <div className="sun" />
            <svg viewBox="0 0 620 455" className="trail" aria-hidden="true">
              <path
                d="M75 264C-46 231 26 64 85 112S10 176 77 75Q103 38 167 53M470 58Q552 29 548 98T604 173"
                fill="none"
                stroke="#d6b48d"
                strokeWidth="2.4"
                strokeDasharray="7 9"
                strokeLinecap="round"
              />
              <g fill="#8862eb">
                <path d="M146 52l41-13-13 37-9-16z" />
                <path d="M165 60l22-21-17 24-4 9z" fill="#5536b2" />
              </g>
              <path
                d="M493 39l9-22m4 31 19-15m-13 29 22-3"
                stroke="#fd826b"
                strokeWidth="7"
                strokeLinecap="round"
              />
            </svg>
            <Image
              src="/desk.webp"
              alt="Pal in a top hat, ready to sketch out a plan at his desk"
              width={1536}
              height={1024}
              priority
              unoptimized
            />
          </div>
        </section>
        {!resume && (
          <section className="starters" aria-labelledby="topic-title">
            <h2 id="topic-title">Or pick a starting point</h2>
            <div className="starter-grid">
              {topics.slice(0, 6).map((t, i) => (
                <Link href={'/start?topic=' + i} key={t} className={'topic tone-' + i}>
                  <Toy name={objects[i]} />
                  {t}
                </Link>
              ))}
            </div>
          </section>
        )}
        <section id="how-it-works" className="explain">
          <div>
            <h2>How it works</h2>
            <ol>
              <li>
                <b>Find your spark</b>Use your own words or tap an idea. You can start without a goal in mind.
              </li>
              <li>
                <b>Make it yours</b>I’ll ask 12 to 20 questions and build a plan around what you love, what
                you have and the time you can spare.
              </li>
              <li>
                <b>Come back as you go</b>Mark real attempts, collect little rewards and adjust your next step
                on busy weeks.
              </li>
            </ol>
          </div>
          <div className="sample">
            <div className="sample-tools">
              <span>Example plan</span>
              <button
                aria-label="Previous example"
                onClick={() => show((example + examples.length - 1) % examples.length)}
              >
                <ChevronLeft />
              </button>
              <button aria-label="Next example" onClick={() => show((example + 1) % examples.length)}>
                <ChevronRight />
              </button>
            </div>
            <article key={title} aria-live="polite">
              <Toy name={prop} />
              <h3>{title}</h3>
              <p>{why}</p>
              <strong>{move}</strong>
            </article>
          </div>
        </section>
        <aside className="origin">
          <Pal mood="cheer" />
          <div>
            <h2>Hi, I’m Dylan.</h2>
            <p>
              I first made Resolution Pal on parental leave because I love a good resolution. I hope Pal helps
              you find one that makes you look forward to the year ahead.
            </p>
          </div>
          <Link href={url} className="magic">
            {resume ? label : 'Let’s go'}
            <ArrowRight />
          </Link>
        </aside>
      </main>
      <Footer />
    </div>
  );
}
