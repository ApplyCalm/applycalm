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

- 2026-12-24 The tests' stand-ins for a provider's tool are links to one script that macOS has checked already. A new script for each test could wait seconds for that check, which stopped commits at random.
- 2026-12-24 The made-up form page of the tests also checks who says that a press was counted, the last message it took from anyone.
- 2026-12-24 The test of pointing in one application while the agent works on another waits for that agent's task before it counts the tasks.
- 2026-12-24 Fixed: the agent's first look at a page could miss a form that sits in a frame of another site's frame. It now waits until each frame of the page is known, for three seconds at most.
- 2026-12-24 A deleted draft that could not be put back stays on offer until it is back, after another application or another save too. A list of drafts that could not be read is read again when the menu opens, and a full list says that it is full.
- 2026-12-24 Deleting the last draft of an application checks its folder first, so it deletes nothing through a link, and it makes no folder.
- 2026-12-24 Messages put aside are called drafts. A deleted one comes back with Undo or `mod+Z`, the line under the box says when one is saved, and Up and Down go through the list.
- 2026-12-24 The agent is told that lines of a message starting with ">" quote what it said before, so it does not take them for your words.
- 2026-12-24 Down no longer empties the message box after you changed a message you brought back and then undid the change. A message of nothing but ">" is not blank in the feed, and in a message that waits your own words stand out from what they quote.
- 2026-12-24 A message put aside comes back whole or not at all, with fields of one name kept apart, and its list opens on the message box while a question waits. Coming back late, it takes no keys from another application.
- 2026-12-24 Put a half-written message aside in its application and take it back, also after a restart. It stays on this computer.
- 2026-12-24 Bring back what you sent in an application with Up in the empty message box, and come forward with Down.
- 2026-12-24 Quote a reply of the agent, or the part you select, in the message box, with room for a comment.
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
- 2026-12-24 Let the pictures for a phone share a tab's debugger with the agent and the look, and keep them from Playwright. Nothing uses it yet.
- 2026-12-24 Add the one way in for a phone's tap, scroll, text and key to a tab: a form leaves only on a tap or key the page heard, on the picture it still shows. The live tab on a phone will use it.
- 2026-12-24 The phone names and orders languages as the desktop does. Its list held a Mac's names, 208, and now holds the desktop's own, 150. A check in a page of the app compares them.
- 2026-12-24 The phone counts comments whose answer was lost as sent only with their switches, clears them when they come late, drops a way back that a switch moved on the computer made old, and keeps showing the agent's work while a helper asks.
- 2026-12-24 On the phone, a permission only the computer gives shows over Stop, the CV's pages go when Settings opens over them or a switch moves on the computer, a job without a CV is read again, and a CV that keeps its language as a word no longer hides that language.
- 2026-12-24 The phone sees when its comments on the CV came although the answer was lost, keeps the way back from the person's own file, and moves the switches only of the changes it read.
- 2026-12-24 A test shows that a phone still sees the pages of the CV and approves it once the window on the computer is closed. What the phone's CV cards leave open is Next 568 to 573.
