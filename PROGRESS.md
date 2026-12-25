# Progress

## Now

Finish the [roadmap](./docs/ROADMAP.md) (the owner, 2026-12-22). Until the app is built the agent merges everything, rule 31 too. In work: `browser-profiles`, `thread-tools`, `phone-live-app`, `usage-limits` and `tab-recordings`. The roadmap says under each open item what is missing. Next action: merge each as it finishes, then start the next set in `dist/finish/STATE.md`.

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

- 2026-12-25 The owner chose to leave out three features of T3 Code: cookie import, the suggested next prompt and Claude's compaction settings. Recordings of the agent's work may be built, off by default. A yes for a job board covers its own site only, and a board that forbids automated tools gets advice to apply by hand.
- 2026-12-25 A message from `applycalm-cli send` that comes as the app starts waits for the turns the app goes on with. It is dropped when that start restores a backup, and `send` says so. `start --wait` ends one minute after a quit when nobody opens the app again, and `start -` takes a link with blank lines around it.
- 2026-12-25 A message from `applycalm-cli send` that comes while the app still starts waits until the app takes messages, and is not lost. At most 20 wait, in their order.
- 2026-12-25 `applycalm-cli start -` reads a link from standard input, the way to give one on Windows, where a terminal can cut it at `&` and run the rest. `start` opens nothing when a newer version saved the workspace, and says that it gave the link to the app.
- 2026-12-25 The wait of `applycalm-cli start --wait` ends when nothing more happens by itself: the person took the application out of the line, its posting closed, or its turn led to no other. It goes on after a quit when the app takes the work up again.
- 2026-12-25 The tests of a page's boxes wait until an answered box has let go of its page and until a frame has loaded, and two tests of the ask-first cards give a slow computer more time.
- 2026-12-25 An agent whose site you take back just before it starts gets no profile either.
- 2026-12-25 A mentioned entry or answer stays out when a longer sentence or a skill gives a password away as a plain word.
- 2026-12-25 Taking a site back in Settings stops an agent that is still starting for it, so your profile and CV don't go to your AI provider. An agent that already has its task goes on, and may no longer act on that site.
- 2026-12-25 Undo on a deleted draft waits while the drafts are read, so a press is never lost. A chip over the message box loses the name of what you deleted, and says why it sends nothing once you took the site back.
- 2026-12-25 A draft loses the name of what you deleted as it is read, at the app's start and in an export, so a crash or a failed write leaves none behind. A draft is saved in one write, so trying again never saves it twice.
- 2026-12-25 The private check reads each whole line of an entry and of a saved answer again, so a date of birth or a passport number after "no." is kept back. A round amount, a date or a line on password resets under a job title no longer keeps an entry out of the menu.
- 2026-12-24 A command line tool for developers, `applycalm-cli`, comes with the app. It lists and shows applications, puts a job link in the app's box, waits for the application, and sends a message to its agent. It cannot submit, confirm or answer anything.
- 2026-12-24 The core can read a workspace without changing it, with the app open or closed. It refuses one that another build of ApplyCalm wrote.
- 2026-12-24 A mention in the box that sends nothing has a warning icon and says why. The "@" menu searches each group by itself, lists the profile over the models, and lists no model once the message holds a mention.
- 2026-12-24 Deleting an application or a profile entry takes its name out of the messages and drafts that mention it. Their chips say it was deleted, and a new entry never gets a removed one's number.
- 2026-12-24 What a message mentions is read again as the last step before the agent gets its task, and none of it goes once the person took the site back. The private check now reads every line of an entry with its title, and a saved answer's own words.
- 2026-12-24 “@” in the message box lists the other applications and the entries of the profile beside the models. A pick stands over the box as a chip, a press on it shows what the agent gets, and drafts and the feed keep it (PRD §7, T3_FEATURES §3).
- 2026-12-24 The turns after the site is confirmed are told what a message mentions: an entry of the profile in full, or another application's company, role and status with the answers saved from it. An answer or an entry that looks private is left out. Nothing writes a mention yet.
- 2026-12-24 The store keeps what a message mentions, an application or an entry of the profile, and reads what that is again for each turn. Nothing writes a mention yet.
- 2026-12-24 The tests of a long message find the part that cuts it again, now that a message can quote the agent.
- 2026-12-24 The heading of a run opened a second time stays in place when the agent's next step arrives.
- 2026-12-24 The test of a second job started while a message with a document goes waits for that job's turn before it asks whether it works.
- 2026-12-24 The first test of the job words stands below the constants it reads, so it runs again.
- 2026-12-24 In a narrow menu of models, the note for screen readers on the picked model stays inside its row.
- 2026-12-24 In a narrow window the buttons of an error stand under its words, which had little room since the button Open Your data came.
- 2026-12-24 The test of a force stop on Windows runs on Linux too, whose shell takes no `--` before the number of a group to end.
- 2026-12-24 The test of a pointing that ends asks for today's rule: a frame that loads another page takes only its own fields from the agent's last read.
- 2026-12-24 The roadmap no longer lists built work as missing: Codex's own approval requests, recovery after a crash, queue and steer, pointing at a field and the phone's connection.
- 2026-12-24 The phone sends you to the page itself for a form that is ready or needs a hand. The live page names a form that waits for Send it, a page that did not open and a press under way, and keeps its size with large text.
