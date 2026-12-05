# Resolution Pal

Turn one meaningful resolution into a realistic first week, a 90-day start, and a simple way to adjust it through the year. The 12-question quiz adapts to what a person says. Tap an answer or use your own words when useful. Finished plans put the next action first and let visitors record their progress in the browser. They include personalized techniques, a way to find any resource that would unblock the first step, calendar reminders, and a Markdown handoff. No account is required.

The 2026 rebuild is live at [resolutionpal.com](https://resolutionpal.com). It uses Next.js, TypeScript, React, Tailwind, and the OpenAI Responses API. Production deploys from `rebuild-2026` to a dedicated Render Node service. The original Flask implementation remains in Git history, and its replaced service is suspended.

## Run locally

Use Node.js 24 LTS and npm.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Fill in a funded `OPENAI_API_KEY` and a random `RATE_LIMIT_SECRET` in `.env.local`. Open http://localhost:3007. The interface and example plan can be explored without a key; personalized generation requires one.

```sh
npm run typecheck
npm test
npm run build
npm run start -- --port 3007
```

## Data and operating limits

- Drafts and finished plans stay in the visitor's browser. Clear them with **Clear my plan**. Browser storage is not encrypted and does not synchronize across devices.
- Answers are sent through the server to OpenAI to generate questions and plans. The server does not save those answers or plans; Responses requests use `store: false`. Provider processing policies still apply.
- SQLite stores aggregate events, cost reservations, and rate-limit counters. Keep it on a persistent disk in production. Its unavailability stops generation rather than silently resetting the allowance.
- The default AI allowance is $5 per UTC day and $15 per UTC month. Reservations include bounded retries and remain charged if the outcome is unknown. This is application accounting, not a guaranteed provider billing ceiling.
- Run a single service instance. This release does not support distributed counters, accounts, email reminders, or public personal-plan links.

## Server routes

| Route | Purpose |
| --- | --- |
| `POST /api/question` | Use the quiz answers so far to generate the next multiple-choice question. |
| `POST /api/followups` | Support the previous interview for clients still open during deployment. |
| `POST /api/plan` | Validate completed answers and return a structured plan. |
| `POST /api/events` | Record an allowlisted aggregate event without goal text. |
| `GET /api/health` | Check readiness without an AI request. |

POST routes enforce same-origin access and bounded inputs. Request and result types are defined in `lib/types.ts`; clients should use those types instead of constructing a second schema.

## Deploy

Use the [release runbook](docs/release-runbook.md) for the existing production service, deployment checks, and rollback. Do not deploy this branch to the legacy Python service. The Blueprint intentionally omits custom domains so that a recreated service must pass preview validation before moving production routing. See the [verification record](docs/verification.md) for the shipped release and completed checks.

The deployed baseline is $7/month compute and $0.25/month for a 1 GB disk, with a $15 application AI allowance. Extra build spending is limited to $0. Bandwidth overages, taxes, and domain renewal are separate. See [Render pricing](https://render.com/pricing).

Run `npm run metrics` in the service's shell to inspect the current UTC day/month's reserved and settled AI allowance and the last seven days of aggregate events. The script opens `DATA_DIR/resolutionpal.sqlite3` read-only and does not display visitor identifiers. Locally it defaults to `./data`; pass `DATA_DIR` explicitly if your local override differs.

Background: [product and promotion history](docs/research.md). Launch material: [LinkedIn draft and demo storyboard](docs/launch.md).

Optional one-time support uses an owner-approved live Stripe Payment Link in `RESOLUTION_PAL_SUPPORT_URL`. The plan reveals it after a reported practice attempt or smaller attempt. Leave the variable empty when no live link is ready. Read the [company plan](docs/company-plan.md) for pilot metrics and how to distinguish Stripe receipts from link clicks.
