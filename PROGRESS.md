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
- 2026-12-24 On the phone the person picks the CV and the language or skips the job, reviews each change to the CV, comments on it, chooses the file, reads the pages of its PDF and approves it.
- 2026-12-24 The phone app holds the CV the person picks, their switches and comments on its changes, the file that goes and the pages of its PDF, which it drops as their screen closes.
- 2026-12-24 A phone can ask for one page of the PDF that Approve CV would send. The computer draws it in a hidden window and sends a picture with the page's words, for as long as that approval waits.
- 2026-12-24 The phone's list and the desktop's notification say Confirm the site when the site is a job board's or a frame's (Next 561).
- 2026-12-24 Quote a reply of the agent, or the part you select, in the message box, with room for a comment.
- 2026-12-24 The made-up form page of the tests checks who sends each message it takes, as CodeQL asked.
- 2026-12-24 The tests of held forms wait for the agent's words in the feed alone, as the announcer for screen readers reads some of them out too.
- 2026-12-24 The line above the phone's list from before the connection was lost is short again, as it now stays in place while the list scrolls.
- 2026-12-24 A window opened right after the answer in the box that says ApplyCalm goes on stays open, and the next close asks nothing.
- 2026-12-24 Settings and the phone app say in plain words what Phone access and Tailscale do and need.
- 2026-12-24 A phone keeps the computer's Tailscale addresses while Tailscale is off there for a while. The computer names its addresses in one order, and Settings reads Tailscale again as the person comes back.
- 2026-12-24 The answer in the box that says ApplyCalm goes on always counts, and a window opened as it leaves the full screen stays. The dev build shows the icon too.
- 2026-12-24 With Phone access on, closing the window leaves ApplyCalm running behind an icon that opens it or quits, and the computer stays awake.
- 2026-12-24 The phone app also calls the computer at its Tailscale address, and says what to check when it cannot reach it.
- 2026-12-24 With Phone access on, the computer also listens on its own Tailscale addresses, and Settings says whether Tailscale is on.
- 2026-12-24 Notice an application the person sent on a page that takes its form away as they press, and read the button they pressed out of reach of the page's scripts.
- 2026-12-24 Tell two quick presses on a busy page apart by when each came, and read a button whose label stands outside its shadow root.
- 2026-12-24 Let the security test pass Electron's setting for scripts in frames, for the tabs of sites alone.
- 2026-12-24 Read the frame the person presses in as the page itself is read, so a form in a frame that goes at the press is followed too, and count a press in a frame for that frame alone.
- 2026-12-24 Read a button by the words that show in it alone, so a hidden Submit in a Save button no longer counts as sent, and read a frame whose button holds a picture with a slot of its own.
- 2026-12-24 Know the button of a double click that the app hears late, and ask about a press in doubt when only the app's own look of the page names a button that sends.
- 2026-12-24 Have the tests of a draft saved in a frame fail when the draft reads as sent.
- 2026-12-24 Forget which frame began each load once the tab's page leaves for another.
- 2026-12-24 On Android the phone app also ends a connection that sends a compressed frame or a header with unusual line ends, which could get past the limit on a message's size.
- 2026-12-24 The phone app opens an application from a row of Needs you. It shows what waits and what happened before, and answers a question, the employer's site and a turn that stopped. One whose next turn waits in the line says so, and can be taken out of it there.
- 2026-12-24 The phone app names whose CV file an approval sends, and reads why the computer did not take one.
- 2026-12-24 A phone's view of an application says once that the agent took the same step twice in a row, such as opening the job.
- 2026-12-24 Tests answer each question and site card from a scripted phone, in English and Arabic, and one answer that comes too late.
- 2026-12-24 The phone sends each press once, and says so when it does not know whether the computer took it. It then reads the application to find out.
- 2026-12-24 A phone's view of an application ends with the last things that happened on it, and a phone hears the computer's name.
- 2026-12-24 The phone app keeps a pairing allowed while it was stopped, hears of the computer's new addresses, marks an old list until the new one comes, hides itself in the app switcher, refuses oversized messages on Android, and leaves the computer's list when the person presses Cancel just after Allow.
- 2026-12-24 The test that times the guard's word lists takes the quickest of 100 rounds, so a busy computer no longer fails it.
- 2026-12-24 A tab only the person used stays theirs alone after a turn fails to start there, and after its application was archived and brought back.
- 2026-12-24 Hand back gives the agent only the page the browser pane shows with that application open. A page the person opened in another application stays unread, also when the turn takes its tab.
