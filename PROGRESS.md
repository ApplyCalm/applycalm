# Progress

## Now

Check Applications on the phone against the updated desktop. A phone can start an application from a link. If the person removes the phone while the desktop reads the first message, the agent gets no task.

The test audit in #521 reduced unit and integration results from 13,279 to 7,477. The 5,422 label examples still run, and all seven package coverage figures match the baseline. Next, integrate two models, the bug report, provider settings and the three guard rules. Continue measuring form reads and the dependency audit.

Finish the [roadmap](./docs/ROADMAP.md). Until the app is built, the agent merges every pull request, including those under rule 31.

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

- 2026-12-26 Paste on the phone keeps a link that was copied alone as it is, and leaves out the signs other scripts put around one. Every application stands under a choice besides All, and the list says when the computer did not send it again. A phone removed while a turn's tools start gets no agent started.
- 2026-12-26 A sheet on an iPhone covers the tab bar. Applications groups yesterday and the rest of this month by themselves, and its search can be emptied with one press. Each status under More has its icon, its colour and its number. At the largest text the link field and Paste come before the explanation.
- 2026-12-26 The phone app has a second tab, Applications, with a search, choices by status and the time each one last changed. A + on it and on Needs you starts an application from a job link, with a Paste button. Settings on the phone has the phone's name and a Help page.
- 2026-12-26 The command line tests wait for the output pipe to close. On Linux a late close could cancel the next test's timer.
- 2026-12-26 The Pi and command line tests reuse model lookups and turns. The tests check the two-second cutoff, the last 2,000 characters of a Codex error and what a refresh sees when the app reports a form was sent.
- 2026-12-26 When Bun 1.4.5 lost the core count after a PDF import, the test runner dropped the files meant to run in sequence. It now runs them in one group.
- 2026-12-26 The guard tests report all misread labels for each rule in a language. The tests of saved answers, stopping a tool and opening an application do less repeated work.
- 2026-12-26 Bun ran tests from other checkouts under dist when their names matched. The unit, coverage and guard speed commands now use paths from the current checkout.
- 2026-12-26 The title of an application that could not be opened reads whole in a narrow window. It goes under the sidebar button and Reload application when the three do not fit on one row.
- 2026-12-26 A second click on Reload application no longer follows a link of the reopened application's header, and a long job search name stays inside that header.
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
