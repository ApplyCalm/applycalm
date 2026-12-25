# Progress

## Now

Finish the [roadmap](./docs/ROADMAP.md) (the owner, 2026-12-22). Until the app is built the agent merges everything, rule 31 too. In work: `browser-profiles`, `thread-tools`, `phone-live-app`, `usage-limits` and `command-line`. The roadmap says under each open item what is missing. Next action: merge each as it finishes, then start the next set in `dist/finish/STATE.md`.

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

- 2026-12-25 The tests of a page's boxes wait until an answered box has let go of its page and until a frame has loaded, and two tests of the ask-first cards give a slow computer more time.
- 2026-12-25 An agent whose site you take back just before it starts gets no profile either.
- 2026-12-25 A mentioned entry or answer stays out when a longer sentence or a skill gives a password away as a plain word.
- 2026-12-25 Taking a site back in Settings stops an agent that is still starting for it, so your profile and CV don't go to your AI provider. An agent that already has its task goes on, and may no longer act on that site.
- 2026-12-25 Undo on a deleted draft waits while the drafts are read, so a press is never lost. A chip over the message box loses the name of what you deleted, and says why it sends nothing once you took the site back.
- 2026-12-25 A draft loses the name of what you deleted as it is read, at the app's start and in an export, so a crash or a failed write leaves none behind. A draft is saved in one write, so trying again never saves it twice.
- 2026-12-25 The private check reads each whole line of an entry and of a saved answer again, so a date of birth or a passport number after "no." is kept back. A round amount, a date or a line on password resets under a job title no longer keeps an entry out of the menu.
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
- 2026-12-25 A message from `applycalm-cli send` that comes as the app starts waits for the turns the app goes on with. It is dropped when that start restores a backup, and `send` says so. `start --wait` ends one minute after a quit when nobody opens the app again, and `start -` takes a link with blank lines around it.
- 2026-12-25 A message from `applycalm-cli send` that comes while the app still starts waits until the app takes messages, and is not lost. At most 20 wait, in their order.
- 2026-12-25 `applycalm-cli start -` reads a link from standard input, the way to give one on Windows, where a terminal can cut it at `&` and run the rest. `start` opens nothing when a newer version saved the workspace, and says that it gave the link to the app.
- 2026-12-25 The wait of `applycalm-cli start --wait` ends when nothing more happens by itself: the person took the application out of the line, its posting closed, or its turn led to no other. It goes on after a quit when the app takes the work up again.
- 2026-12-24 A command line tool for developers, `applycalm-cli`, comes with the app. It lists and shows applications, puts a job link in the app's box, waits for the application, and sends a message to its agent. It cannot submit, confirm or answer anything.
- 2026-12-24 The core can read a workspace without changing it, with the app open or closed. It refuses one that another build of ApplyCalm wrote.
- 2026-12-24 The test of a force stop on Windows runs on Linux too, whose shell takes no `--` before the number of a group to end.
- 2026-12-24 The test of a pointing that ends asks for today's rule: a frame that loads another page takes only its own fields from the agent's last read.
- 2026-12-24 The roadmap no longer lists built work as missing: Codex's own approval requests, recovery after a crash, queue and steer, pointing at a field and the phone's connection.
- 2026-12-24 The phone sends you to the page itself for a form that is ready or needs a hand. The live page names a form that waits for Send it, a page that did not open and a press under way, and keeps its size with large text.
- 2026-12-24 The phone app shows an application's page live. Open the page, press Take control or tap, then tap, scroll and zoom in the picture. Leaving the screen ends it. Typing, lists and a page's messages stay on the computer for now. What it leaves open is Next 600.
- 2026-12-24 The phone app keeps the state of a watched tab: its newest picture, who holds it, what became of a tap, and taps, drags and pinches at any zoom. No screen shows it yet.
- 2026-12-24 A second Enter right after a stop by keyboard sends no half-written message. Stop stays off when you leave an application that is stopping and come back, and the keyboard goes on in the message box when a phone stops the run.
- 2026-12-24 Force stop still finds the agent's programs when a look at them failed, or when one hands over to the next as it ends.
- 2026-12-24 A check of its own keeps Force stop from ever ending the app, its parents, its own group or a program older than the turn. It then ends only the program the app started itself, and says that it failed.
- 2026-12-24 From the press on Stop until the agent has ended, the feed, the button and a screen reader say Stopping. Stop and Force stop work by keyboard alone, and a second click right after a stop does nothing.
- 2026-12-24 A Stop from a phone after Force stop no longer hides that force was used. The feed still says it.
- 2026-12-24 Force stop first makes the agent's programs stand still, so none starts another as it ends. It never ends a program that got the number of one that ended, and on Windows it waits until the agent has ended.
- 2026-12-24 An AI tool killed for a tool outside the lockdown leaves no program of its group running either.
- 2026-12-24 Force stop takes the place of Stop when an agent has not answered for 9.5 seconds. The feed says it was used, and a new agent can start at once.
- 2026-12-24 A stop that had to kill an AI tool also ends the programs that tool left running. A Stop from a phone, a crashed tab and a page off the public web force themselves once the agent has not answered.
- 2026-12-24 A turn that has not answered its stop in 9.5 seconds can be ended by force, with its AI tool's program and every program that one started. Quitting, deleting and handing over force it by themselves. The page's button comes with the next change.
- 2026-12-24 Each AI tool's program starts in a group of its own and is told to the turn that runs it, so a stop by force can find it and all it started.
- 2026-12-24 The foot of the message box gives Drafts, the mode and the agent a room each. The agent picker had measured a shared one, and at some widths the whole page went blank.
- 2026-12-24 A test shows that a phone that takes the tab while a step waits for a yes takes its card back as a no.
- 2026-12-24 Turn a card's buttons off again for a second when the window comes back into sight.
- 2026-12-24 Name an option with no words by its value on the card of a step, where it read as clearing the field.
- 2026-12-24 Run on a yes only the steps its card showed, and hold a no to an option wherever the page moves it in its list.
- 2026-12-24 Keep what the agent read of the page and its other frames when one frame loads another page, so an allowed step still runs.
- 2026-12-24 Say in the specs what is read just before a yes is used, what a yes to an option covers and when a no comes back, with new pictures of the cards and the picker.
