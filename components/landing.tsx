'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Dices, Flag, Sparkles } from 'lucide-react';
import { hasQuizDraft, readJourney } from '@/lib/journey';
import { paceFor } from '@/lib/pace';
import { localDate } from '@/lib/dates';
import { track } from '@/lib/client';
import { objects, topics, type ObjectId } from '@/lib/workshop';
import { Restore } from './backup';
import { Header, Footer } from './header';
import { Toy } from './pal';
import type { SavedJourney } from '@/lib/types';
import './landing.css';

const examples: [ObjectId, string, string, string, number][] = [
  [
    'book',
    'Read for pleasure',
    'After dinner on Mondays, Wednesdays and Fridays, I’ll read a book I picked for fun for 10 minutes.',
    'Read one paragraph. Leave the book open to the next one.',
    3,
  ],
  [
    'paint',
    'Sketch everyday objects',
    'After breakfast three days a week, I’ll spend 10 minutes sketching something I can see from my seat.',
    'Draw the outline of my mug in one continuous line.',
    6,
  ],
  [
    'heart',
    'Save family stories',
    'After lunch on Sundays, I’ll spend 15 minutes recording a family memory, with permission.',
    'Send a photo and ask “What happened just after this?”',
    10,
  ],
];

export default function Landing() {
  const [saved, setSaved] = useState<SavedJourney | null>(null);
  const [example, show] = useState(0);
  const [year, setYear] = useState<number>();
  useEffect(() => {
    const now = new Date();
    setYear(now.getFullYear() + Number(now.getMonth() >= 10));
    try {
      setSaved(readJourney());
      if (!sessionStorage.getItem('resolutionpal.visited')) {
        track('visit');
        sessionStorage.setItem('resolutionpal.visited', '1');
      }
    } catch {
      /* Browsers can deny storage. */
    }
  }, []);
  const [prop, title, aim, fallback, idea] = examples[example];
  const plan = saved?.plan;
  const pace =
    saved && plan?.goal && plan.goal.kind !== 'once' && plan.companion?.accepted !== false
      ? paceFor(
          plan.goal,
          plan.companion?.tallies ?? [],
          saved.intake.startDate,
          localDate(),
          saved.intake.minutesPerWeek,
        )
      : undefined;
  const draft = !plan && hasQuizDraft(saved);
  const building = !plan && !!saved?.quickDraft;
  const url = plan ? '/plan' : building ? '/quick' : draft ? '/start' : '/quick';
  const label = plan
    ? 'Open my plan'
    : building
      ? 'Continue my plan'
      : draft
        ? 'Continue the quiz'
        : 'Build my plan';
  return (
    <div className="home">
      <Header resume={!!plan} />
      <main id="main-content">
        <section className="trailhead">
          <Image
            src="/trail.webp"
            className="landscape"
            alt="Pal, map in hand, on a winding trail up a mountain"
            width={1983}
            height={793}
            preload
            unoptimized
          />
          <div className="home-width">
            <div className="hero-text">
              <div className="season">
                <Flag size={16} fill="currentColor" />
                {plan ? 'Welcome back' : [year, 'Resolution planner'].filter(Boolean).join(' ')}
              </div>
              <h1>
                {plan ? (
                  <>
                    Ready for your
                    <br />
                    <em>next step?</em>
                  </>
                ) : (
                  <>
                    Make a resolution
                    <br />
                    you’ll <em>actually keep.</em>
                  </>
                )}
              </h1>
              <p>
                {plan ? (
                  <>
                    <strong>{plan.title}</strong>
                    <br />
                    {pace?.title ??
                      (plan.companion?.finished ? 'You reached your finish!' : 'Your plan is right here.')}
                  </>
                ) : (
                  'Hi, I’m Pal! Let’s turn your goal into a weekly plan that fits your life, even on the busy days.'
                )}
              </p>
              <Link className="magic" href={url}>
                {label}
                <ArrowRight strokeWidth={2.6} />
              </Link>
              <div className="perks">
                {(plan || draft || building
                  ? ['Saved in this browser']
                  : ['Free', 'No sign-up', 'About a minute']
                ).map((t) => (
                  <span key={t}>
                    <Check size={16} strokeWidth={3.2} />
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
        <div className="home-width">
          {!plan && (
            <section className="starters" aria-labelledby="topic-title">
              <div className="starter-title">
                <h2 id="topic-title">Pick a starting point</h2>
                <Link href="/quick?shuffle=1">
                  <Dices size={21} />
                  Surprise me
                </Link>
              </div>
              <div className="starter-grid">
                {topics.slice(0, 6).map((t, i) => (
                  <Link href={'/quick?topic=' + i} key={t} className={'topic tone-' + i}>
                    <Toy name={objects[i]} />
                    <span>{t}</span>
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
                  <b>Find something worth repeating</b>Choose a habit or write your own. For a project, a
                  specific target or a little discovery, try Pal’s guided quiz.
                </li>
                <li>
                  <b>Try it on for a week</b>Pick days that work, set a cue and see how your time adds up.
                  Decide what you’ll do when life gets in the way.
                </li>
                <li>
                  <b>Come back, even after a break</b>Start a timed session, log what you did and see what
                  it’ll take to finish. Your progress stays in this browser.
                </li>
              </ol>
              {!plan && (
                <Link className="quiz-link" href="/start">
                  <Sparkles size={18} />
                  Take the AI quiz · 12–20 questions
                  <ArrowRight size={18} />
                </Link>
              )}
            </div>
            <div className="example-page" id="examples">
              <div className="sample-toolbar">
                <span>
                  Example plan · {example + 1} of {examples.length}
                </span>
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
                <p>{aim}</p>
                <strong>On a busy day</strong>
                <p>{fallback}</p>
                {!plan && (
                  <Link href={'/quick?idea=' + idea}>
                    Make it mine <ArrowRight size={18} />
                  </Link>
                )}
              </article>
            </div>
          </section>
          <aside className="founder">
            <Image src="/desk.webp" alt="" width={220} height={147} unoptimized />
            <div>
              <h2>Hi, I’m Dylan.</h2>
              <p>
                I first made Resolution Pal on parental leave because I love a good resolution. I hope Pal
                helps you find one that makes you look forward to the year ahead.
              </p>
            </div>
            <Link href={url} className="magic">
              {label}
              <ArrowRight />
            </Link>
          </aside>
          <Restore />
        </div>
      </main>
      <Footer />
    </div>
  );
}
