import type { Metadata } from 'next';
import Link from 'next/link';
import { Footer, Header } from '@/components/header';

export const metadata: Metadata = { title: 'Privacy & your plan', alternates: { canonical: '/privacy' } };

export default function PrivacyPage() {
  return (
    <>
      <Header minimal />
      <main id="main-content" className="legal-page">
        <Link href="/" className="text-button">
          ← Back to Resolution Pal
        </Link>
        <p className="eyebrow" style={{ marginTop: 36 }}>
          A LITTLE CLARITY
        </p>
        <h1>Your plan. Your browser.</h1>
        <p>
          Resolution Pal is a free personal project by Dylan Sellberg. Here’s what happens to the information you
          share.
        </p>
        <h2>Your answers and finished plan</h2>
        <p>
          Your draft, plan, and check-in progress are saved automatically in this browser’s local storage. They are
          not saved to an account or a personal-plan database on our server. Someone using this browser could see
          them. Use “Start over” to erase them across tabs, or clear this site’s browser data. Private browsing and
          clearing browser data can also remove your plan, so copy or print anything you want to keep.
        </p>
        <h2>How AI is used</h2>
        <p>
          The quick planner builds your plan on this device. Your typed goals, cues, reasons, backup steps and timer data stay in this browser during planning and practice.
          During the AI interview, we send your answers, including any budget or commitments you share, through our server to OpenAI to choose follow-up questions and build a plan. If you request a revision, we include the
          previous recommendation. If you ask Pal to rethink a step at check-in, we send the current resolution,
          action, time budget, smaller alternative and selected obstacle. Ordinary check-ins stay in your browser.
          We ask OpenAI not to store the response as an application record. OpenAI may still retain data for abuse
          monitoring or other purposes under its{' '}
          <a href="https://developers.openai.com/api/docs/guides/your-data" target="_blank" rel="noreferrer">
            API data policies
          </a>
          . Please avoid including sensitive details or information about other people.
        </p>
        <h2>Finding resources for your plan</h2>
        <p>
          If you choose to search for a resource, we send the public search terms shown in the interview or under
          “Edit search terms” and any city or neighborhood you enter to OpenAI’s web search. We only use the separate city field for that lookup. The lookup omits your quiz transcript and plan. Keep street addresses and personal details out of search terms. A match from “Find it for me” or a resource you choose to keep is
          saved with your plan in this browser and appears in copied, printed, and agent handoff versions. Opening
          an external search or result is subject to that service’s privacy practices.
        </p>
        <h2>Keeping the tool working</h2>
        <p>
          We use a security cookie and a hashed network identifier to limit abuse and spending. The server keeps
          request identifiers and rate-limit records for up to seven days, along with aggregate counts such as
          plans created, sessions opened or logged, reported attempts, targets reached, exports, errors and AI usage. These records do not include your
          answer text or finished plan. We do not use advertising trackers. Our hosting and AI providers may
          maintain their own technical logs.
        </p>
        <h2>Sharing and saving</h2>
        <p>
          “Share Resolution Pal” shares the website address, not your answers or plan. Copying, printing, and
          downloading happen in your browser. Calendar downloads contain reminder dates and general prompts. The
          agent brief includes your plan and progress. It can reflect details from your answers. You can opt in
          to include selected answers verbatim, such as your budget or the commitments you work around. Preview
          it before sharing it. You decide which agent receives it. Resolution Pal cannot contact your agent or
          schedule a check-in on its own.
        </p>
        <p>
          A backup is an unencrypted file containing your plan, settings, selected interview notes and check-ins. It omits the full interview transcript.
          Keep it private. Restoring a file replaces the current plan and draft on this device after you confirm.
          Your browser reads the file locally. Clearing the plan won’t delete any downloaded files or calendar entries.
        </p>
        <h2>A helpful starting point</h2>
        <p>
          AI can make mistakes. Use your judgment and adjust the plan to your circumstances. Resolution Pal offers
          general goal-planning ideas, not medical, legal, or financial advice.
        </p>
        <h2>Questions?</h2>
        <p>
          You can reach Dylan through{' '}
          <a href="https://www.linkedin.com/in/dylsell" target="_blank" rel="noreferrer">
            LinkedIn
          </a>
          .
        </p>
        <p style={{ marginTop: 36, fontSize: 12 }}>Updated December 23, 2026.</p>
      </main>
      <Footer />
    </>
  );
}
