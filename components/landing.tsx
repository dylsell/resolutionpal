'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Dices, Flag } from 'lucide-react';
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

const examples: [ObjectId, string, string, string, string, number][] = [
  [
    'book',
    'Read for pleasure',
    'After dinner on Mondays, Wednesdays and Fridays, I’ll read a book I picked for fun for 10 minutes.',
    'Read one paragraph. Leave the book open to the next one.',
    '“How many nights did you read? If dinner ran late, did one paragraph feel doable?”',
    3,
  ],
  [
    'paint',
    'Sketch everyday objects',
    'After breakfast three days a week, I’ll spend 10 minutes sketching something I can see from my seat.',
    'Draw the outline of my mug in one continuous line.',
    '“Which sketch was the most fun? Let’s pick the next object before breakfast.”',
    6,
  ],
  [
    'heart',
    'Save family stories',
    'After lunch on Sundays, I’ll spend 15 minutes recording a family memory, with permission.',
    'Send a photo and ask “What happened just after this?”',
    '“Whose story did you save on Sunday? What’s one question you’d love to ask next?”',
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
  const [prop, title, aim, fallback, checkIn, idea] = examples[example];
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
  const url = plan ? '/plan' : '/start';
  const label = plan ? 'Open my plan' : draft ? 'Continue interview' : 'Start my interview';
  return (
    <div className="home">
      <Header resume={!!plan} draft={draft ? 'interview' : building ? 'quick' : undefined} />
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
                    Make your best
                    <br />
                    <em>resolution yet.</em>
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
                  <>
                    Pal’s AI interview builds a plan around your life. Give the Markdown brief to{' '}
                    <strong>your AI agent</strong> so it knows how to keep you accountable.
                  </>
                )}
              </p>
              <Link className="magic" href={url}>
                {label}
                <ArrowRight strokeWidth={2.6} />
              </Link>
              <div className="perks">
                {(plan || draft
                  ? ['Saved in this browser']
                  : ['12–20 quick questions', 'Free', 'No sign-up']
                ).map((t) => (
                  <span key={t}>
                    <Check size={16} strokeWidth={3.2} />
                    {t}
                  </span>
                ))}
              </div>
              {building && (
                <Link className="quiz-link" href="/quick">
                  Resume my quick plan <ArrowRight size={16} />
                </Link>
              )}
            </div>
          </div>
        </section>
        <div className="home-width">
          {!plan && !draft && (
            <section className="starters" aria-labelledby="topic-title">
              <div className="starter-title">
                <h2 id="topic-title">Pick a starting point</h2>
                <Link href="/start?topic=6">
                  <Dices size={21} />
                  Surprise me
                </Link>
              </div>
              <div className="starter-grid">
                {topics.slice(0, 6).map((t, i) => (
                  <Link href={'/start?topic=' + i} key={t} className={'topic tone-' + i}>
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
                  <b>Tell Pal what matters</b>Pick an answer or write your own. Pal uses your answers to
                  choose the next question, from what motivates you to what got in the way last time.
                </li>
                <li>
                  <b>Make it fit your week</b>Get a measurable goal, a first step and a backup for busy days.
                  Share your budget and area if you want help finding what you need.
                </li>
                <li>
                  <b>Give your AI agent a job</b>Download the Markdown brief and share it with your agent. It
                  explains when to check in, what counts as progress and how to help after a missed week.
                </li>
              </ol>
              {!plan && !building && (
                <Link className="quiz-link" href="/quick">
                  Prefer a quick plan without AI?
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
                <strong>Your agent might ask</strong>
                <p>{checkIn}</p>
                {!plan && !draft && (
                  <Link href={'/start?idea=' + idea}>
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
