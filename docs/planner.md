# From a resolution to a first attempt

The homepage opens a three-step planner for repeatable activities. The guided quiz remains available for people exploring an idea, building a specific skill or setting a project target.

## Try the reading plan

1. Choose **Read or learn** and **Read for pleasure**. The default is ten minutes after dinner on Monday, Wednesday and Friday. Over 44 successful weeks, that adds up to 22 hours with eight weeks off.
2. Choose **Test my plan**. Pick the most likely obstacle, edit the two-minute fallback and save. A reader might settle on “Read one paragraph and mark the next line.”
3. In **Today**, try the tiny step or open a full session. Finishing the timer alone records nothing. A tiny attempt is recorded separately from a full day. Use **Roadmap** to inspect the year and **Reminders** to download a calendar or backup.

The planner runs in the browser. The existing quiz and optional AI services still use the server. The calendar file uses general event titles and requires import into a calendar app. A downloaded backup contains the plan, settings and progress in plain text and omits the quiz transcript. Restoring it requires confirmation.

## After a break

The calendar starts on the chosen date. Changing the schedule keeps recorded weeks at their original requirements. A change of activity or start date begins a new record. The planner asks before replacing saved progress.

The browser test starts on January 2, 2027. A reader logs one of three practice days and returns May 1. Pal offers one paragraph as a restart and estimates 35 successful weeks are still possible. The reader can accept a target of 29 weeks with six off, then choose Mondays only. January still shows one of three days. Lowering the new weekly goal cannot turn January into a completed week.

## Verify locally

Run the site on port 3007 using the [README](../README.md) instructions. With Node 24, set `CHROMIUM` to a Chromium executable if needed, then run the following checks.

```sh
npm run typecheck
npm test
PORT=3007 node scripts/check-quick.mjs
```

The browser runner intercepts analytics and fails on unexpected API calls. It covers 320, 390 and 1366 pixel widths, a custom activity, a simulated four-month break, an entire year with 44 practice weeks and eight weeks off, timer controls, edits, duplicate-day protection, the calendar file and a backup round trip. Inspect screenshots in `test-results/quick/`. For the independent quiz suite, follow [the sample provider instructions](workshop.md#reproducible-checks).

## Measure follow-through

For the [opt-in pilot](company-plan.md), record which planner each volunteer chose, how many started and how many finished a plan. After the first seven days from each chosen start date, ask “What did you actually try, and what got in the way?” Count full practice and smaller attempts separately. Buying supplies or exporting a calendar counts as preparation. The pilot threshold is at least 12 attempts and 16 replies among 20 completed plans. Include missing replies in the denominator.

For a longer follow-up with consent, record whether someone returned after a missed week and whether they reached the original or an adjusted target by year end. Keep those two outcomes separate. The anonymous event totals from `npm run metrics` cannot establish individual retention or a causal lift in completion.

## Artwork

The built-in imagegen tool used `public/desk.webp` as the character reference for an original illustration. The optimized website asset is [public/trail.webp](../public/trail.webp). The generation prompt follows.

```text
Use case: stylized concept art. Asset type: ultra-wide edge to edge website hero illustration, landscape 2.5:1 panoramic image. Image 1 is a character reference. Same Pal mascot (identical round glasses, flushed cheeks, cinnamon hair, top hat with golden band, brown coat, gold buttons and cute proportions). Reimagine him as the delighted little explorer of a new year. Absolutely no typography or UI.
Composition is critical: ALL focal action MUST be in the right HALF. Left 50% must be a pristine vast empty VERY LIGHT PALE powder blue sky fading to near white at the horizon, with only a few wispy soft white cloud edges. Reserve this clear sky for me to overlay my own large headline later. Only the bottom 8 percent of this left half has gentle soft distant green hills.
On the RIGHT side, center the cute large full-body Pal at x=70%, y=55%, with his hat top at y=18%, feet at y=91%. Facing us with a happy smile, stepping forward on a path with one little boot up, wearing a little teal hiking backpack with a rolled up yellow camping mat and holding an open, cream paper treasure map with a little red dotted line and red X. Other hand raised waving. A couple of small golden four-point sparkles beside his hat. Surround him with a beautiful stylized alpine miniature world. A winding sandy path through curving fresh green grassy hills dotted with a few tiny yellow wildflowers, chunky whimsical little pine trees with layered tiers, soft blue mountains with snow-capped tips in the background right, one small bright coral triangular flag at the top of the peak to his right. Wispy fluffy puffy white clouds in the pale azure sky. Horizon on right half. No other characters.
Premium, tactile 3D stop motion clay art direction, soft felted texture, bright optimistic morning light, delicious luminous happy colors, amber edge light. Use shallow depth of field, elegantly simplified, no busy detail. Art directed like a major animated movie. Keep the wide empty area on left and very top 14% pure light sky. No borders. No writing. No text. No desk.
```
