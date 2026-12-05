# Resolution Pal operating memo

December 2026

## The product bet

Help someone turn an intention into a first attempt they can make this week. The interview identifies what they want to do, what would make it appealing, and what is actually in the way. The plan gives them the next move, help finding an essential resource when needed, and a smaller way back when the first attempt slips. They can keep their plan, reminders, and agent handoff without creating an account.

Free task breakdown is already available. Goblin Tools offers it and charges $3 a month for durable features such as sync and history. Lifeplans offers free planning and a $4.99 monthly tier. GoalsWon charges $90 a month for ongoing human accountability. Our testable advantage is getting more people from a vague intention to an actual attempt. [Goblin Tools Pro](https://goblin.tools/Pro/About) · [Lifeplans pricing](https://goalplanner.io/pricing) · [GoalsWon pricing](https://www.goalswon.com/pricing/)

One live walkthrough for a beginner watercolor journal separated finding portable paints, packing supplies, and making a plant study on a Saturday walk. The first question request returned HTTP 503. A second run completed the interview and plan. This is a useful sample for inspecting the experience and one reason to check failure rates during the pilot.

## What we measure

The north star is the share of completed plans whose owners report a first real attempt during the seven days beginning on their chosen start date. Doing the activity counts, including a smaller retry that still involves actual practice. Track buying supplies, booking a class, and saving an export as preparation. An attempt report reflects the person's account of what they did. Keep standard attempts and smaller retries visible separately.

This release puts the next action and smaller retry on the plan and adds aggregate events. Browser-local records are voluntary self-reports and may disappear with browser data or a device change. Server totals group occurrences by day and campaign. Use those totals to spot friction and estimate costs. Use the opt-in pilot for the seven-day cohort measure, since aggregate events cannot join each plan to its attempt.

## The first pilot

1. Verify a production journey from plan creation through reporting an attempt, restarting with the smaller version, and exporting. Check a case that requires an outside resource and one where the person can begin immediately.
2. Recruit until 20 volunteers have completed real plans and chosen start dates within seven days. Record how many pilot volunteers start and how many finish the interview. Use Dylan’s LinkedIn network and a brief demo that follows a plan through a real attempt. The 2024 post drew 3,304 impressions and the separate February 2026 post drew 98 site visits. They show channel reach from two different launches. Use a fresh reporting window and the tagged LinkedIn link for this pilot. [Promotion history](research.md) · [Launch draft](launch.md)
3. Ask once after each participant’s first week what they actually tried and what got in the way. Tally attempts over all completed pilot plans whose first week has elapsed. Report missing replies separately. Treat at least 12 attempts among 20 completed plans and at least 16 replies as a first decision threshold. These are pilot targets. If the sample falls short, fix the most common barrier and repeat the pilot before expanding promotion.

## The cash experiment

After someone records a practice attempt, show a modest invitation to leave an optional one-time tip. The complete plan and all downloads are free. Use a hosted payment link with a suggested $5 and a customer-selected amount. Keep checkout hidden until the owner has verified a live link, payout destination, and the public support and statement information people will see. Stripe permits tips for services provided, and handles the checkout and confirmation. [Payment Links](https://docs.stripe.com/payment-links/create) · [Stripe tip requirements](https://support.stripe.com/questions/requirements-for-accepting-tips-or-donations) · [Account activation](https://docs.stripe.com/get-started/account/activate)

At standard US card rates, a $5 tip nets about $4.56 before refunds or taxes. Five such tips cover the current $22.25 monthly envelope for compute, disk, and the configured AI allowance. The envelope excludes labor, domain, bandwidth overage, and taxes. As a scenario, 300 completed plans at an assumed $0.04 in AI cost per completion would use $12 of the $15 AI allowance. At 1% tip conversion across those 300 plans, three tips yield about $13.67 after processing. Measure AI spend across the whole funnel, including abandoned interviews, before replacing the assumption. [Stripe pricing](https://stripe.com/pricing) · [Production cost baseline](release-runbook.md)

Track tip-link clicks as interest and settled payments net of fees and refunds as cash. Review completed plans, first-week attempts, failed requests, costs, and cash each week. Expand distribution after the pilot shows people take action and the service holds up. Test paid follow-through only when a later cohort returns for help adapting the plan and volunteers to pay for that continuing value. Keep the one-time tip as an independent experiment.
