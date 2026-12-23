# Pal’s workshop

## Interview and release behavior

Choose **Start my interview** to open `/start`. Home page topics, examples and surprise picks start the same AI interview with the selected idea as the first answer. The [quick planner](planner.md) is a separate on-device option at `/quick`. The visitor answers ten to eighteen discovery questions, makes an explicit weekly time choice after choosing a vision for the year and picks a start date at the end. This makes twelve to twenty questions. The review, optional search, reveal, revisions and weekly reports are separate actions. The plan endpoint requires a complete plan in this mode. It cannot ask a twenty-first question.

A new interview uses `guided`. Short replies and tappable examples share the same question. We count every question offering a text reply toward the 60% cap, even when a suggestion is tapped. The UI, local draft checks and both API routes share the same budget. Each limit uses the shortest possible completed interview given the current turn. A twelve-question interview has at most seven open prompts. At twenty, the maximum is twelve. Time, date, the year choice and the target stay multiple choice.

Before proposing a year, the model reads the full interview including the latest answer. It can ask a new question or offer three visions. The server checks short excerpts against the actual selected or written answers. A skill needs a named capability and its use. Learning for work also needs a role or recognizable responsibilities. Ask for neither employer names nor identifying details. A rich answer can cover multiple decisions. Check targets for the task and check the pitch for the skill, use and work context. A mismatch prompts a repair. These checks use word overlap as a safeguard, so the live review must also check meaning and quality.

The browser posts the selected answers and short decision notes with `workshop: true`. Pal checks cited answer fragments for the factors that affect an achievable first session and an appealing year. A missing factor or material uncertainty extends the interview within its limit. Pal can offer a surprise on a creative decision. The surprise does not add an interview turn. The same engine handles all goal categories. Pal’s poses, props and pins are static artwork.

The workshop records which decisions are settled and carries forward volunteered facts only when a quote matches a selected answer. It narrows the available question types on the server. A new wording or a new decision note cannot reopen an answered cue, barrier, or recovery choice. A broad topic, method or unspecified project cannot stand in for an activity. A written answer can supply several facts at once. Near-duplicate options and prompts are checked against the transcript. Each edit discards the choices and evidence downstream of that edit.

New drafts use `ambitionFirst`. Pal learns the specific activity and its appeal, then offers three visions for the year. The selected vision carries a measurement type and the one access or setting question that matters, if any. Time, baseline and the relevant prerequisite inform the target. Pal explores competing responsibilities, surroundings and a spending limit before recommending an amount. If needed, it explores the motivation beyond a stated preference. The model chooses the next open question using the full answer history. A long opening leaves fewer optional questions so there is room for a measurable goal and a way to restart. The draft on screen reflects only the answers up to the current question. Earlier drafts retain the time choice after turn three.

Pal asks about a reliable cue, what has gone wrong before, how to restart after that specific barrier and the kind of support the person wants from an AI agent. On review the optional search accepts public terms and a broad area for nearby results. Only the search request receives the separate area field. A saved match may itself identify a place.

**Start over** confirms before removing this browser’s draft, plan and progress. The finished plan includes a downloadable Markdown agent brief with a preview and selectable check-in preferences. Extra verbatim interview notes are opt-in for the brief. The backup includes those notes. The brief is a snapshot. Any scheduling or ongoing coaching happens in the agent the person chooses.

The target question follows the baseline and weekly budget. For a practice, the visitor picks minutes per day, distinct days per week and a number of successful weeks out of 52. The server checks each proposed schedule against the weekly limit and checks the plan’s normal routine against the chosen schedule. Cumulative goals count a concrete unit over 12 months. Each new option has an estimated time per unit, checked against 44 active weeks to leave eight free. For walking distance, the floor is 12 minutes per kilometer or 20 per mile. These are planning estimates. Series have 2 to 12 distinct deliverables with one named stage each. Changes in ambition respect the same bounds. A single finish is a separate explicit choice. Checkpoints show proportional targets. A lower or higher ambition changes the target carried into the plan.

The progress meter records days or completed units for a selected week. Logging a day or finished unit records the check-in in the same action. A smaller effort or reflection adds no units, and correcting a tally preserves explicit reflections. Partial weeks stay in the record, progress survives gaps, and editing a week replaces its entry. Weekly amounts and the annual total stay in this browser and are included in the text and agent exports. The calendar retains neutral reminder titles.

Older clients retain their existing API contracts. On the review page of an older interview, “Go deeper with Pal” keeps up to six opening answers preceding the annual vision and starts a new branch. The new client resumes older adaptive drafts, keeps their answered turns and asks for the missing commitments. The original browser storage key is unchanged. Progress, awarded pins and weekly history are local. The model receives current challenge details only on an explicit request for coaching. Search receives only the public query and optional area. See the privacy page for disclosures.

## Reproducible checks

Use Node 24 and run `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. For browser verification without a funded account, start the loopback sample provider in a separate terminal with `node scripts/sample-provider.mjs`. In a fresh shell run the following commands.

```sh
export PAL_SAMPLE=1
export OPENAI_BASE_URL=http://127.0.0.1:3049/v1
export OPENAI_API_KEY=offline-test-only
export RATE_LIMIT_SECRET="$(openssl rand -hex 32)"
export APP_ORIGIN=http://localhost:3000
export DATA_DIR="$(mktemp -d)"
npm run build
npm run start -- --port 3000
```

Run `node scripts/check-workshop.mjs` in a third terminal. Set `CHROMIUM` to a Chromium executable if it is outside `/usr/bin/chromium`. The runner requires a demo banner. The work scenarios cover typing, taps, a changed role, a rich opening and the mix of question types. Run them alone with `CAREER_ONLY=1`. It uses a fresh browser context per journey, clicks through each goal, exercises the long interview with synthetic extra questions and checks mobile sizing, changes, recovery, exports, clearing and progress. Screenshots and the sample PDF are in `test-results/workshop`.

The sample provider serves scripted examples. It cannot personalize arbitrary written answers, run a web search or evaluate the quality of live suggestions. Keep all sample variables and the test database out of release builds. Running `npm run build` in a clean shell without the sample settings restores the release build.

## Live checks and deployment

In a clean checkout with a privately configured OpenAI key in `.env.local`, run `node --env-file=.env.local --import=tsx scripts/smoke-workshop.ts`. Append a scenario number from 1 to 11 for one run. This spends provider credit and uses a separate temporary quota database with a $1 ceiling per run. Inspect the actual answers and recommendations, especially the two work-skill cases, the reading cases and the maker’s schedule. Check the first project, real constraints, cue, time allowance, instruction quality and the range of the year’s activities. Check a sourced item by opening the provider page in a real end-to-end walkthrough. Also try an unfamiliar goal with a short written answer.

Deploy only the verified revision through the existing Render service on `rebuild-2026`. Follow [the release runbook](release-runbook.md). Retain the persistent disk and existing budget settings. Verify the deployed commit, readiness, domain redirects, a complete journey and aggregate metrics. Roll back to the prior verified Node release if needed.

The reporting script lists aggregate interview completion, generated plans, accepted pitches, revisions, attempts, check-ins, returns, adjustments and stage completions. Counts describe events. They cannot identify visitors or establish cohort retention.

## Diagnosing generation failures

Run `npm run metrics` in the service shell. Each rejected provider attempt increments `ai_followups_failure` or `ai_plan_failure`. An automatic retry can recover that request. The `_recovered` counter is a subset of successes. The `_exhausted` counter records a generation call that returned an error after retries ended. Budget, billing and storage errors can stop the request separately. These counts include no answer text.

- `invalid_focus_ready` means the model proposed another question when the answers already supported a choice of goals. The retry asks only for those choices.
- `invalid_focus_outcome` means an activity is still missing. A medium like “books” can guide a follow-up about genres or topics. The retry asks for that decision while there is still room in the interview.
- `invalid_year_path` includes a mismatched roadmap type, invalid stages or invalid timing. Guided annual plans use the selected measurement and a fixed number of ordered stages. The app assigns quarterly dates for habits and cumulative goals. A project series has one evenly spaced deadline per project, rounded up to the next whole month. Existing plans keep their dates.
