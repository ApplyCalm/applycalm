# Progress

## Now

Finish the [roadmap](./docs/ROADMAP.md) (the owner, 2026-12-22). Until the app is built the agent merges everything, rule 31 too. In work: `phone-pictures`, `phone-live-tab`, `composer-extras`, `ask-each-step`, `red-main`, `phone-away` and `phone-cvs`. `phone-press` is ready and merges together with `phone-pictures` and `phone-live-tab`. The roadmap says under each open item what is missing. Next action: merge each as it finishes, then start the next set in `dist/finish/STATE.md`.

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
