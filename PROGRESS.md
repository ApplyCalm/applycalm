# Progress

## Now

The first of seven performance changes reads a job link in one query. Next, measure the Usage query with completed and interrupted runs, then the chart, sidebar, runs index, form parsing and audit checkout.

Finish the [roadmap](./docs/ROADMAP.md). Until the app is built the agent merges every pull request, including those under rule 31. The Usage page, the new look, the feed fix and the option to limit CPU use during checks are on main. Next, verify that a single failed read during Take control still shows one error on main. Finish the three guard rules, test reliability, applications on the phone, two models, traces, the bug report and provider settings before starting the next set.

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
- 2026-12-25 The app counts what each AI tool says it used as the agent works, a helper, a side chat and a CV import among them. No screen shows it yet.
- 2026-12-25 The workspace keeps what each turn of an AI used, as numbers alone, for 92 days or as long as the person says. A deleted application's counts stay without saying whose they were.
- 2026-12-25 A phone lists a job an outside agent suggested once you added it on the computer, and never shows its card. A test holds that.
- 2026-12-25 A job an outside agent suggests stays apart from the copies you keep for the same job. It starts and sends none of them, and the agent hears nothing of them.
- 2026-12-25 A suggestion's number from ApplyCalm to an outside agent stays with one posting. An answer, an Off or a key that couldn't be saved or deleted says so in Settings or on the card, also when two fail at once.
- 2026-12-25 When another program holds the address of outside agents, Settings says to use another one if you don't know that program, because it may have your agents' key.
- 2026-12-25 The key of outside agents is hidden until you press Show, and the text for an agent can be read before it is copied. Each trouble has its own button to try again. A suggested job stays in view while you search the sidebar, and the line after your answer says whether the job was added.
- 2026-12-25 The first review of outside agents is worked in. Revoke deletes the old key before it makes a new one, another address has a new key and leaves one server, and a yes is kept before the job is added. The text to copy names the server `applycalm-jobs`, so Codex still runs inside ApplyCalm.
- 2026-12-25 An agent you use outside ApplyCalm can suggest a job, once you turn that on in Settings under Outside agents. The job waits in the sidebar and on its card for your yes, and Revoke cuts off every agent.
- 2026-12-25 An agent outside the app gets two tools of its own, to suggest a job and to read how that suggestion stands. Nothing in the app starts them yet.
