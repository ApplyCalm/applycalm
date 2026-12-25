# Progress

## Now

Merge the problem report once its checks pass on the combined desktop build. The two-model CV comparison is on main since [#523](https://github.com/ApplyCalm/applycalm/pull/523).

Next, integrate the provider settings and the three guard rules. The second test audit waits on `tests/halve-suite` until those are merged, as the owner chose on 2026-12-26.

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

- 2026-12-26 Settings has Add provider above the list of providers, with T3 Code's steps, and each added setup has a page of its own to change or delete it.
- 2026-12-26 The agent menu lists every setup of a provider under its own name and colour, with the models its own tool offers. Mentions, favourites, notices and CV imports name the setup they mean.
- 2026-12-26 A provider can have several setups, each with its own name, colour, path, folder, arguments and variables. A pick, a job search, a helper and the fallback model name the one they run with, and checks, sign-ins, model lists and limits belong to one. Codex accounts and saved picks stay as they are.
- 2026-12-26 The test of an AI tool that ignores the request to stop its sign-in gives the tool a shorter wait, so it ends in under a second.
- 2026-12-26 A double click on Open on GitHub no longer passes the warning about private text. A report also finds a password in quotes or with Arabic vowel signs, a Windows path with forward slashes and a phone number without its town's code.
- 2026-12-26 A report checks for private labels in Arabic, Spanish, French, German and Portuguese, and says when the saved profile could not be read. Changing, clearing or closing a report stops a GitHub page that has not opened yet, and a double press on Close no longer reaches the page behind it.
- 2026-12-26 “Report a problem” stands in Settings, in the notice of an error and in the commands. The person writes and edits every word, and a press opens GitHub's new-issue page in their own browser with the text filled in, or copies it. The app sends nothing. Of an error the report holds its kind, time and places in the app's own code, never its message.
- 2026-12-26 The pictures show the CV card before and after the two-model option, the choice of accounts and the two drafts side by side in English and Arabic.
- 2026-12-26 A kept version of a CV is the one the person read: what they turned off in the copy stays off in the first one, a keep from a third application takes its own pair, an approved version is compared even when both say the same, and a run on its account's own model reads "Default model" (council round 2 on two models).
- 2026-12-26 The end-to-end test of tailoring with two models holds that the Usage page counts each version for its own application, provider and model.
- 2026-12-26 Tailoring a CV with two models names the model of each version, keeps only the version the person read, and says when both models made the same one. The dialog says that two models use about twice as much of the AI plan.
- 2026-12-26 Removing a phone while the desktop reads the first message now stops the turn before the agent gets a task.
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
