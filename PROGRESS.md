# Progress

## Now

Verify Traces on main after the merge. Check that Test can reach a local collector before Save and that clearing the saved address stops tracing. The job link, Usage and sidebar changes are on main. The Pi tests now stop the helper on timeout and catch a missing first reply. Next, measure form parsing and the dependency audit checkout. The index for saved runs follows the provider settings migration.

Finish the [roadmap](./docs/ROADMAP.md). Until the app is built the agent merges every pull request, including those under rule 31. The Usage page, the new look, the feed fix and the option to limit CPU use during checks are on main. Take control now reports one error for a single failed read. Finish the three guard rules, test reliability, applications on the phone, two models, the bug report and provider settings before starting the next set.

The [score](./docs/ENGINEERING.md) on twenty forms without a playbook is 257 of 263, as [ENGINEERING §2.4](./docs/ENGINEERING.md) says why.

See [owner answers](./docs/log/owner-answers.md), [owner review](./docs/log/owner-read.md) and [roadmap](./docs/ROADMAP.md).

## Next

The numbered items are in [next.md](./docs/log/next.md), which is frozen. Add a new one at its end. Next 1 needs the owner.

## Questions

See [answers](./docs/log/owner-answers.md) unless a line names another place.

3. Register `applycalm.app` and `applycalm.dev` when the site exists. The owner reserves `applycalm` on npm now (2026-11-30).

Questions 1, 2, 4 to 67, 69 to 78, 83 to 87, 90 to 105, 107 and 119 are answered.

68. On 2026-12-08 the owner said to go on without them, using the recommendation, T3 Code and what works with the app. The owner can change [Claude's choices](./docs/log/owner-answers.md).

## Log

- 2026-12-26 A second click on Reload application no longer opens the side chat of the application that comes back. The button keeps clear of the side chat button's place, and in a narrow window the title is cut short.
- 2026-12-26 Traces for developers says first whether traces are on and where they go, what each step tells and when a test goes out. A typed address says that it is not saved. One that can't be used takes the keyboard back to its field.
- 2026-12-26 Took the pictures of Traces for developers again with the new look, and gave the dot of a running test the colour of the other marks.
- 2026-12-26 A trace now starts with the work it times, counts only the calls it had no room for, and stops for good as the app quits. Test says when a web page answers, and what it says is always of the last press (council on traces, round 1).
- 2026-12-26 Developers can have ApplyCalm send traces to an OpenTelemetry collector of their own, under Settings, Advanced. It is off until an address is saved. A trace holds names of steps, times, counts and kinds of errors, and no text of the person, a page or a job.
- 2026-12-26 Two tests that stop Pi after its first reply now fail when the reply never comes. Before, their fallback limit let them pass.
- 2026-12-26 A test of Pi that gives up now ends the Pi it started and fails. Before, the program stayed, and one such test kept the whole check from ending.
- 2026-12-26 The sidebar keeps each job's next step without its feed. When jobs change together, the latest refresh includes every change and reads linked copies together.
- 2026-12-26 The Usage chart and tables share one set of totals. Each row's timestamp is read once across all 90 days.
- 2026-12-26 Usage totals the time for all included applications together. It finds the first interruption once per run and still excludes helpers and unanswered requests.
- 2026-12-26 Starting a turn that only needs a job link now reads that link in one query. A job search can still start without a link. Site confirmation still checks the last request.
- 2026-12-26 Recorded the Take control error notice before and after the fix in English and Arabic. The pictures omit the local log path.
- 2026-12-26 When the page of another application for the same job could not be told of a change, it is told again. An error that is over no longer makes a later one show too soon.
- 2026-12-26 One fault of the workspace as you press Take control shows as one error in the notice, and no longer as three.
- 2026-12-26 `APPLYCALM_CHECK_CORES` refuses a number too large to pass on exactly, and says which numbers it takes.
- 2026-12-26 `bun run check` runs the same checks on about three cores when `APPLYCALM_CHECK_CORES=3` is set, so a person can work on the computer meanwhile. CI sets nothing and runs as before.
- 2026-12-26 The feed shows the message you send or the question you ask a helper, even when the site card fills the window.
- 2026-12-26 Fixed the last points of the council on the new look: the header's way to a question is an outline while any question's Send shows, and it keeps one size.
- 2026-12-26 Fixed what the first council round and the design critique found in the new look: icons in dark with More contrast, a header button that fills whenever Send is out of sight, and a reached limit in amber.
- 2026-12-26 Took the approved pictures again with the look the owner chose: neutral surfaces, a blue main button and coloured icons.
- 2026-12-26 Filled the header's way to a question only while its answer is out of sight.
- 2026-12-26 Said the next step in fewer words in the sidebar, with the full words on hover.
- 2026-12-26 Gave each page, settings section and kind of file one icon colour, and made company initials grey.
- 2026-12-26 Kept surfaces neutral, made the main button blue in light and dark, and named its colour in one token.
- 2026-12-26 The Usage page asks before a shorter time deletes counts. It says “No API key used” where “None” read as free, gives a model's cost with the tokens it covers, draws a bar only for a number it knows, and marks a limit that is reached or may run out with an icon.
- 2026-12-26 Settings has a Usage page: tokens, cost and limits of each AI, for 24 hours to 90 days, by provider, model, application, account and day. The person can set the price of a model they pay for by the token, choose how long the counts are kept and delete them.
- 2026-12-26 Counts a person deleted stay deleted, also while a turn is at work. The app keeps only what a tool said, never a 0 in its place, and a run it closed on lasts until the last thing saved of it.
- 2026-12-26 What the agents are told was checked for stale and contradicting lines. A playbook no longer hands the tab over for a question a card can ask, Greenhouse's no longer says that every button is refused, and a helper that checks something is asked for every problem it finds. AGENTS.md, the README and DEVELOPERS.md say what is there now.
- 2026-12-26 ApplyCalm's tools keep an agent's connection open between two calls. A call that came after a long step could fail before. A stop still closes the connection at once, and so does a request without the turn's key.
- 2026-12-25 Each AI tool's client hands on what the tool itself says a turn used: tokens by kind and model, Kiro's credits, and a cost only where the tool names one. Nothing is reckoned or guessed. The first step of the Usage page.
