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
- 2026-12-24 The foot of the message box gives Drafts, the mode and the agent a room each. The agent picker had measured a shared one, and at some widths the whole page went blank.
- 2026-12-24 A test shows that a phone that takes the tab while a step waits for a yes takes its card back as a no.
- 2026-12-24 Turn a card's buttons off again for a second when the window comes back into sight.
- 2026-12-24 Name an option with no words by its value on the card of a step, where it read as clearing the field.
- 2026-12-24 Run on a yes only the steps its card showed, and hold a no to an option wherever the page moves it in its list.
- 2026-12-24 Keep what the agent read of the page and its other frames when one frame loads another page, so an allowed step still runs.
- 2026-12-24 Say in the specs what is read just before a yes is used, what a yes to an option covers and when a no comes back, with new pictures of the cards and the picker.
- 2026-12-24 Say "Waiting for you" on the browser's bar while a card waits, name several steps and a refused one on their cards, and turn both buttons on once the window has shown the card for a second.
- 2026-12-24 Run a step the person allowed once, write one that ran after its call left to the run's record, and hold a no in every way the step comes back.
- 2026-12-24 Read the whole page anew just before the person is asked and again just before the act, so a yes cannot go to another field.
- 2026-12-24 Find the option of a list before the person is asked about it, show its label on the card, and choose it only while its label, value and place are the same.
- 2026-12-24 The agent also reads that its step may wait behind a card about a step it sent before, not only behind its own.
- 2026-12-24 Say in the specs how Ask before each step works and what it keeps, with pictures of its card, its picker and its setting.
- 2026-12-24 Add the picker of Ask before each step and Fill and ask when unsure, in the message box for one application and in Settings for the rest.
- 2026-12-24 Ask the person on a card before each step of the agent in the page, when they chose that, and check the page again after their yes.
- 2026-12-24 Let the app stop an act of the agent just before it changes the page, once the guard has allowed it.
- 2026-12-24 Make every table of a new workspace in one go, so two connections of the app that open it at once no longer wait five seconds and fail.
- 2026-12-24 Keep the mode the person picks for an application, Ask before each step or Fill and ask when unsure, in a column an older workspace gains empty.
- 2026-12-24 Give the agent words to read when a step waits for the person's yes, gets a no or finds the page changed.
- 2026-12-24 The browser's tabs can open in more than one profile, each with its own sign-ins. A test compares every setting a new profile's session gets with the first one's.
- 2026-12-24 Two fields of one name in a message show the heading over each, on their chips and on a draft.
- 2026-12-24 The agent and its helpers are told exactly which lines of a message are quotes, so a line such as ">60,000 EUR a year" counts as your own words.
- 2026-12-24 A deleted draft that could not be put back stays on offer until it is back, after another application or another save too. A list of drafts that could not be read is read again when the menu opens, and a full list says that it is full.
- 2026-12-24 Deleting the last draft of an application checks its folder first, so it deletes nothing through a link, and it makes no folder.
- 2026-12-24 Messages put aside are called drafts. A deleted one comes back with Undo or `mod+Z`, the line under the box says when one is saved, and Up and Down go through the list.
- 2026-12-24 The agent is told that lines of a message starting with ">" quote what it said before, so it does not take them for your words.
- 2026-12-24 Down no longer empties the message box after you changed a message you brought back and then undid the change. A message of nothing but ">" is not blank in the feed, and in a message that waits your own words stand out from what they quote.
- 2026-12-24 A message put aside comes back whole or not at all, with fields of one name kept apart, and its list opens on the message box while a question waits. Coming back late, it takes no keys from another application.
- 2026-12-24 Put a half-written message aside in its application and take it back, also after a restart. It stays on this computer.
- 2026-12-24 Bring back what you sent in an application with Up in the empty message box, and come forward with Down.
- 2026-12-24 Quote a reply of the agent, or the part you select, in the message box, with room for a comment.
- 2026-12-24 The tests' stand-ins for a provider's tool are links to one script that macOS has checked already. A new script for each test could wait seconds for that check, which stopped commits at random.
- 2026-12-24 The made-up form page of the tests also checks who says that a press was counted, the last message it took from anyone.
- 2026-12-24 The test of pointing in one application while the agent works on another waits for that agent's task before it counts the tasks.
- 2026-12-24 Fixed: the agent's first look at a page could miss a form that sits in a frame of another site's frame. It now waits until each frame of the page is known, for three seconds at most.
- 2026-12-24 A test shows that nothing goes in from a phone that leaves while its tap, key or text waits for the page to draw. What the live tab leaves open is Next 574 to 576.
- 2026-12-24 The live tab on the phone refuses more: nothing goes in from a phone that left, a tap in another site's frame ends with that phone's control, Enter and the arrows open no list on an old picture, a hidden option cannot be chosen, a tap through a turned or mirrored frame is refused, and a very long list comes cut to 1 MB and says so.
- 2026-12-24 Tell a phone the size of a picture in the page's own pixels at any zoom, so a tap lands on what the picture shows there. On a page at 125% it landed a quarter too far.
- 2026-12-24 Say in ARCHITECTURE §8 and PRIVACY what a phone sees and does in the live tab.
- 2026-12-24 Test the live tab from a scripted phone in the real app, from the list of what waits to Submit.
- 2026-12-24 Let a phone the person allowed watch the live tab of any application, take control of it, fill it and press Submit there. The phone app cannot show it yet.
- 2026-12-24 Let a person's Send it from their phone go only while that phone holds the tab of the form, asked again just before it goes. The live tab on a phone will use it.
- 2026-12-24 Keep which turns run with the person's own tools, as no phone may touch a tab beside one.
- 2026-12-24 Give a tab the width of the phone that holds it, and its own size back after, with what was typed still there. The live tab on a phone will use it.
- 2026-12-24 Give the words of a page's message to a phone too, and let the first answer close it on both. The live tab on a phone will use it.
- 2026-12-24 Give the options of a page's drop-down list to a phone as text and take its choice, which counts as no press, so a form that goes on a choice is held. The live tab on a phone will use it.
- 2026-12-24 Give each thing a phone does in the live tab a number of its own, which the computer answers with what became of it, and let a picture name the tab and the page it shows.
- 2026-12-24 Test a tap and text made on the pictures a phone gets, on the page's own form and in one from another site.
- 2026-12-24 Stream pictures of a tab for a phone at the phone's own pace, also from a window out of sight, while the agent works and while a form waits for Send it. Nothing uses it yet.
