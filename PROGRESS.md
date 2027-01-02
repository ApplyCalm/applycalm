# Progress

## Now

The code audit of 2027-01-01 is closed. A council of three read its 1,318 findings. The bugs went in with #752 to #755, and the repeated code, small cuts and weak tests with #756 to #761. What the work found beside them is Next 1419 to 1450. The owner then had the thread "ApplyCalm: everything in one place" settled, and the work below goes on in one new thread ([AGENTS.md](./AGENTS.md)). One pull request is open at a time, in this order:

1. The end-to-end tests are done (#762, #763), and so is what they led to: the words of a longer Arabic CV for a screen reader on the phone (#764), and a CV whose language was saved by its name (#765).
2. Applications from another computer (T3_FEATURES row 135) are built, with the way through ApplyCalm's own server as the last part (#766). The phone was tried through the real server on 2027-01-02. Nobody has tried another computer that way.
3. The open boxes of the roadmap that need nothing from the owner. On `main` since #781: dates and kept-out lines in My profile, answers and forms through a quit and a crash, a quit on a busy Mac, closed parts of a form, one press for one application (#772), a start on a damaged workspace (#774), a waiting line whose account is signed out (#775), boxes that a page draws itself and the question above a group of choices (#777), a stuck turn, menu shortcuts and a held form at ten tabs (#779), the person's own text in a box a page builds, with ordinary words that the guard took for private ones (#780), and a day in a calendar whose month changes by arrows alone (#781). Copy, the zoom and minimize no longer stop the agent (#784), a quit right after Submit keeps that the form may have left (#787), a press that needs a new tab says when no more fit (#788), and a date typed in a box whose calendar opens stays (#789). In work are the rest of Next 1193, date pickers that open by a press (`feat/date-pickers`), and a form whose page gives its last answer by itself (`fix/self-completed-forms`, Next 1525 and 1526).
4. The first trials on a real Windows PC (#773), on a real Linux desktop (#776) and on a real iPhone (#782). On the iPhone a whole application ran to Submit on the same network, over mobile data through ApplyCalm's own server and over Tailscale.
5. What the owner asked for on 2027-01-02: a guide in the app to connect from outside with Tailscale (#786) and a new CV from a file on the phone (#790, Next 1160). Their six answers of that evening led to `feat/country-endings`, with the letter "ə" in it, to `feat/kept-drafts` (Next 451) and to `feat/cv-review-whole`, a review of a CV file on the computer that shows all its Save writes (Next 1530). They also asked about the Microsoft Store as a way to Windows that costs nothing. After a trial on the Windows PC and a council of three, the owner chose no Store ([RELEASING](./docs/RELEASING.md#windows)).

Pi with the person's own setup is on `main` since 2027-01-01 (#748), so all seven AI tools have their switch there.

Waiting for the owner:

- Ten real applications, with the signed Mac build they got on 2027-01-03, and five testers.

Built, and still to be tried: a shutdown, Windows and a Linux desktop with the window closed, "Replace your file" on a real phone, and the phone app from a shop. The own setups of Codex, Claude Code, OpenCode, Antigravity, Grok Build, Kiro and Pi ran on stand-ins or a scripted model, and no real AI has asked through one yet. No released build has the address of ApplyCalm's own server.

Finish the [roadmap](./docs/ROADMAP.md). Until the app is built, the agent merges every pull request, including those under rule 31.

On 2026-12-30 two runs on the same twenty saved forms without a playbook scored 259 and 260 of 263. One CV accounted for the difference. See [ENGINEERING §2.4](./docs/ENGINEERING.md#24-the-score-on-real-forms).

See [owner answers](./docs/log/owner-answers.md), [owner review](./docs/log/owner-read.md) and [roadmap](./docs/ROADMAP.md).

## Next

The numbered items are in [next.md](./docs/log/next.md), which is frozen. Add a new one at its end. Next 1 needs the owner.

## Questions

See [answers](./docs/log/owner-answers.md) unless a line names another place.

3. Register `applycalm.app` and `applycalm.dev` when the site exists. The owner reserves `applycalm` on npm now (2026-11-30).

Questions 1, 2, 4 to 67, 69 to 78, 83 to 87, 90 to 105, 107 and 119 are answered.

68. On 2026-12-08 the owner said to go on without them, using the recommendation, T3 Code and what works with the app. The owner can change [Claude's choices](./docs/log/owner-answers.md).

## Log

- 2027-01-03 The part "Now" names what is on `main` by now, #784 to #790, and what is in work.
- 2027-01-02 The agent fills a form in Azerbaijani. The guard no longer takes its letter "ə" for one that tricks a reader, except in a word of a private field or of a button in English or another language, as "Pəssport" and "Enviər" (Next 1200).
- 2027-01-02 Two companies under one end of a country, as one.co.uk and two.co.uk, count as two websites. The person's Submit on one no longer waits beside an agent on the other, and both can be worked on at once (Next 1307).
- 2027-01-02 The owner's six answers of the evening are written down: drafts stay on disk, the computer's CV review shows everything, the letter "ə", a short list for co.uk and com.sa, when the ten real applications come, and only a guide for the AI tool that needs Node.
- 2027-01-02 The phone sends a new CV's text only where it said, also after a wait for the run before it. What the person typed for an AI in Settings counts, and the phone then names no company. Remove reaches no file that is still opening, and a file turned away leaves why the last run brought nothing (council on 1160, round 2).
- 2027-01-02 On the phone, a PDF that holds only pictures of text keeps Choose a file as its first button, with My profile under it. The pictures of a new CV's pages are new, in light English and dark Arabic.
- 2027-01-02 On the phone, phone numbers, email addresses and links in the Arabic check of a new CV read from left to right.
- 2027-01-02 On the phone, an application that stopped for want of a CV leads on with Try again once a CV is there, and a saved CV says where its facts are.
- 2027-01-02 On the phone, a file that waits for a new CV has its row in Needs you and counts on the tab, and its row reads the same there and over the CVs.
- 2027-01-02 The check of a new CV on the phone says what Edit changes, what comes after Save and which file employers get, and its question about an end before its start names both dates.
- 2027-01-02 When the phone and the computer changed the same place in the check of a new CV, the phone shows both and asks. Before, it saved its own without a word.
- 2027-01-02 The computer says so when a phone saved the new CV, and a phone's Save leads its page to no application. A phone's file that takes too long to read is no longer called damaged.
- 2027-01-02 A look at the import that began before a press on the phone no longer gives Save and the fields back while that press waits for its answer.
- 2027-01-02 On the phone, a look at the new CV that brings no answer in time can be made again, and a Save the person left shows nothing at the next new CV. A file added at the computer no longer reads as gone (Next 1160, council on `phone-new-cv`).
- 2027-01-02 A phone's file is read before it takes the place of the one before it, and is turned away once the import became something else meanwhile. A phone's Save that fails leaves the computer's review and its own Save alone. Both are from the council's first round on the new CV from a phone
- 2027-01-02 A phone's yes to have its CV file read holds for the Codex account and the AI provider it was said for. Another account looked the same to the computer, so the file went there without a word. Now the phone asks again (Next 1160, council on `phone-new-cv`).
- 2027-01-02 A phone's Save of a new CV that names no CV, or two of them, is refused before anything is written. It wrote the entries and contact details first and said no after that (Next 1160, council on `phone-new-cv`).
- 2027-01-02 A phone's press to read or remove its CV file reaches that file alone. A file the computer still opens, or one that took the place of the first, is left as it is.
- 2027-01-02 Every place on the phone where a person needs a first CV now has a button to make one from a file: an empty My profile, Prepare applications, How you fit and an application that stopped for want of a CV. Needs you no longer sends them to the computer for it, and Help says that the phone can do it. In the review a job's line is lighter than its heading, and a stopped run has the app's own stop mark.
- 2027-01-02 A new CV from a file was walked through on an iPhone simulator, in English and Arabic. A damaged file or one that holds only pictures now says so there, and another file takes the place of the first. Both were told as an import that is gone. The question about an end date names its entry, and without a connection the review says that the person can go on. Pictures in `docs/design/reviews/phone-new-cv/`.
- 2027-01-02 The phone shows all that the AI found in a CV file sent from it. The person leaves out or corrects each part there and saves, and the new CV opens. Needs you names a review that waits. What they changed stays on the phone until Save, so the way back names it before they leave.
- 2027-01-02 The phone's list of CVs has a button for a new CV from a file. The person chooses a PDF or Word file, sees which AI gets its text, has it read and can stop that. Each end of the reading says what to do next, and a lost answer is never taken for one. The phone's own review of what was found comes with the next piece.
- 2027-01-02 Phones can have a new CV made from a file they send: six calls take the file, say how far the import is, have the AI read it, stop that, remove it and save it. They join the computer's one import. Of two Saves at once one counts, and nothing is saved of a review that is another than the phone showed. The phone's screens follow.
- 2027-01-02 The review of a CV file from a phone shows all that its Save writes: each new contact detail, the links, the summary, every new job and the dates, with a way to leave out each. The computer's review of its own files stays as it is, and Next 1530 asks about it. No phone sends such a file yet (Next 1160).
- 2027-01-02 The review of a CV import, its fields and what its Save sends stand in core, where the phone app can read them too, as the forms of My profile do. Nothing changes on the page.
- 2027-01-02 A page that asks its site about a date the agent typed, gives its form's last answer itself and sends the form seconds after the key that follows now waits for the person too.
- 2027-01-02 A form that a page sends for a typed date also waits for the person when the page checks that date with its site first, longer than the typing waits (council on the typed dates).
- 2027-01-02 A date typed in a box whose calendar opens stays once the box is left. Bootstrap's date picker emptied the box and daterangepicker wrote today's date, as both hear of typed text only when a key goes up. ApplyCalm now tells them so, and a form the page sends for it waits for the person.
- 2027-01-02 A date typed in a box whose calendar opens stays once the box is left. Bootstrap's date picker emptied the box and daterangepicker wrote today's date, as both hear of typed text only when a key goes up. ApplyCalm now tells them so, in the same hold as the typing, and closes the calendar with Escape.
- 2027-01-02 When a page's own new tab finds no room, the row under the browser's bar asks the person to look at the page before they press again, as its form may have gone out already. It says so once for each press, stays with the tabs it is about, and takes no question's place.
