# Progress

## Now

The fixes of the code audit are in work, in the owner's audit thread. A council of three read the 1,318 findings of the read-only audit at `a1b9837be`. Its verdicts, work lists and the findings left alone are in `/private/tmp/applycalm-slop-audit.624hjw/council/` on the owner's Mac. The bugs come first, in four pull requests: the phone (#752, merged), the browser and the checks (#753), the desktop (#754) and the core (#755). Then come the repeated code, the small cuts and the weak tests, 923 findings in ten lists. After them the owner wants the thread "ApplyCalm: everything in one place" settled and the work below done in a new one.

The owner has one thread for all of ApplyCalm since 2026-12-31 ([AGENTS.md](./AGENTS.md)). One pull request is open at a time, in this order:

1. Applications from another computer (T3_FEATURES row 135). The list, the questions, the site, a stopped run, the waiting line and "Mark as applied" (#749), the cards of fit and of CV changes with the pages of the file (#750), and the live page (#751) are built. The owner asked on 2027-01-01 to stop after #751. What comes next, once they say so: the test waits of Next 1413, which are written on the local branch `test/waits-that-wait` and need their pull request, then the way through ApplyCalm's own server.
2. The open boxes of the roadmap that need nothing from the owner.

Pi with the person's own setup is on `main` since 2027-01-01 (#748), so all seven AI tools have their switch there.

The code audit is closed. Its last reports are Next 1294 and 1402.

Waiting for the owner:

- The trial on their iPhone 16 Pro Max. They write "connected" when the phone is ready. A new CV from a file on the phone (Next 1160) is built after it.
- Ten real applications, the certificate for Windows, five testers, and the phone app on a real phone.

Built, and still to be tried: a Windows app that updates itself, and a shutdown, Windows and a Linux desktop with the window closed. The own setups of Codex, Claude Code, OpenCode, Antigravity, Grok Build, Kiro and Pi ran on stand-ins or a scripted model, and no real AI has asked through one yet. No released build has the address of ApplyCalm's own server.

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

- 2027-01-01 Two faults planted for the design checks stand where nothing on the page can cover them, so their tests don't lean on the page's layout.
- 2027-01-01 The app's page gets nothing of Electron's own back when it stops hearing of a change. It got the list of what the preload code hears.
- 2027-01-01 Five tests of the desktop no longer hang on the machine's pace or on a stand-in, as the council asked. One of them now has a real file that cannot be removed.
- 2027-01-01 Six tests of the design checks fail now when a check goes blind to an inert page, misses words over the product's name, or takes the focus or a style sheet from the page it reads.
- 2027-01-01 The preload code uses its two helpers for every call with no answer and every word with nothing beside it, where 13 files wrote them out. The page can call and hear what it could before.
- 2027-01-01 The two tools that search what the person saved share one search, and sign-in and a turn read Codex's events in one way. What the agent gets stays the same.
- 2027-01-01 The guard reads each address once and builds its lists of a name as on an ID without a step that did nothing. It decides as before.
- 2027-01-01 On a prepared pack, an earlier press on “Show CV file” that worked no longer takes away the error of a later one.
- 2027-01-01 Another 38 tests of the desktop's pages fail when the behaviour they name breaks. Each was seen to fail on source that was broken for it.
- 2027-01-01 Settings rows, form pages, confirmations and the end of a held form in the desktop's pages now come from one place each, where two or more copies stood. Nothing changes for a person.
- 2027-01-01 Comments in the desktop's pages that repeated the code are gone, and seven that were out of date or unclear are right again. Nothing changes for a person.
- 2027-01-01 The check of the files that the phone app loads also looks into the server's contract, and refuses a database, a late import and a log behind a comment.
- 2027-01-01 The record of an application never shows Applied without the site that confirmed it, also when it is read while the form arrives. The tests of a read beside a write now say when the two never met.
- 2027-01-01 Two cuts of the desktop's repeated code are corrected, one of which had made the code longer. Nothing changes for a person.
- 2027-01-01 The tests of the desktop's main process and scripts fail when what they name breaks, and their titles say what they check.
- 2027-01-01 The desktop storage tests fail when what they name breaks. Each was tried with that behaviour broken.
- 2027-01-01 The desktop tests share the fixtures that stood in two or more files. Nothing changes for a person.
- 2027-01-01 Repeated code of the desktop app stands in one place. Settings says of archiving what the question before it says, and a failure that could not be told no longer skips the next press on a wait for the usage limit.
- 2027-01-01 Comments of the desktop app that repeated the code under them are gone, and the one on the look of the browser stands on its own setting again. Nothing changes for a person.
- 2027-01-01 The end-to-end tests that act on a page in a tab share one copy of each helper. They check what they checked before.
- 2027-01-01 The test of a window place that cannot be saved leaves no file behind.
- 2027-01-01 After a crash, the app follows no link in place of a CV's record on Windows either.
- 2027-01-01 After a crash, the app reads the record of a CV through one open file, so nothing can take its place between the check and the read.
- 2027-01-01 After a crash, the approved Word copy stays also when another program holds the record of its CV. “Try again” on the empty list of another computer shows that it reads.
- 2027-01-01 Tests now fail when the phone sends no second try or saves with the wrong version, when a page reaches one private address beside a public one, when a Word style or a ZIP date changes, and when a button's colour under the pointer stops reading. The rule for what the phone can load covers every core file the phone app uses.
- 2027-01-01 On the phone, a site card takes its two answers, and what each tells the computer, from one place that a test checks for every kind of site. The phone app, the CV code and the scripts that record Codex hold less repeated code.
- 2027-01-01 The browser finds where a block of a page ends in one place, and asks a list for its empty choice by the field it belongs to. Nothing changes for a person.
- 2027-01-01 The phone shares the field limits and lock screen placeholders with the computer. Its currency search reuses the names in each language.
- 2027-01-01 Harness tests now check the model and prompt sent to the AI, the order of approvals and which application gets the saved job.
- 2027-01-01 The harness tests share a recorded Codex turn, a CV and a job. The OpenCode harness uses the same summary instructions as the other command line tools.
- 2027-01-01 Browser tests now catch a missing field, a repeated tab announcement and a listing cut before its last complete line.
- 2027-01-01 The phone keeps every saved Tailscale address that its list has space for. On a question for several forms, the marked choice is the one that goes out, also with a space typed beside it.
- 2027-01-01 Once the person moves an application back to Applied, its line no longer offers to undo that. A CV does not go back to an application while one of two forms waits for Send it. Downloads with very long names are kept, and the phone keeps the address at which the computer answers.
- 2027-01-01 The end-to-end test of one answer for several forms sets one application at a time. It had failed since the app takes two.
- 2027-01-01 After a crash, the approved CV also comes back when the new file had the same name in other letters, which a Mac and Windows take for one. A Word copy that nobody approved goes. An answer of several choices shows its words where it could mean two sets of them.
- 2027-01-01 The design check reads the page again when a media rule inside a style rule starts to apply. Its test used a setting that the app's own sheet has too, which hid that the last change had lost this.
- 2027-01-01 The phone's line that asks you to check your CV files stays until you close it, also when the phone locks. It no longer shows for a change that no CV can have, such as the pay you look for. A job link beside a very long run of spaces no longer freezes the phone app.
- 2027-01-01 The phone asks you to choose again if your CV disappears and to check which files employers get if a profile reply is lost. VoiceOver announces trouble opening a site, and the Arabic confirmation warns that taking the computer’s version discards your edits.
- 2027-01-01 When ApplyCalm starts on Android, it tries again to delete temporary CV copies left in its cache after a failed deletion or an interrupted read.
- 2027-01-01 The phone reads a job link even when thousands of full stops follow it. Only currency codes in the list can come first in a salary search.
- 2027-01-01 The coverage check fails when one suite of a part left a report that names no file, also beside a full one.
- 2027-01-01 The test of a quote from a job list checks a digit that takes two places in memory at the start of the quote too.
- 2027-01-01 The design check reads the page again when a nested media rule starts to apply or the same scroll moves a different column.
- 2027-01-01 The design check now counts text under an opaque red, yellow or black cover as hidden.
- 2027-01-01 The coverage check now rejects a part that has a folder but no report or only empty reports.
- 2027-01-01 When two CVs list contracts that began together and ended on different dates, ApplyCalm flags a missing contract if the agent combines them during a correction.
- 2027-01-01 The calendar recognises September in full. Job lists keep the last line when it fits exactly and check whole letters and digits when matching a quote.
- 2027-01-01 A late edit or removal on the computer can no longer change a different answer saved in the meantime. The workspace keeps the highest answer number it has used.
- 2027-01-01 Shared answers keep the exact choice, and searches recognize accented titles and the latest location for a link. After a restart, applications keep their order and dates, and the phone keeps the latest comment on each CV change and the computer's Tailscale address.
- 2027-01-01 ApplyCalm keeps both downloads when a long name repeats and recognizes the last file in a full folder after a crash. New CV names avoid Windows device names and extra spaces, and email links use the line breaks mail apps expect.
- 2027-01-01 If the desktop app cannot start, the release check reports it at once. The form tests now watch for focus changes through all four cases, and the message and reminder tests use distinct IDs and a fixed date.
- 2027-01-01 Save this job keeps the page you clicked, even if you switch tabs. Find jobs recognizes closing notices with HTML character references, and you can retry a failed read of a recording or another computer's applications.
- 2027-01-01 After a crash during CV replacement, the app restores the last approved files. An older build leaves unreadable CV drafts intact, a failed queue refresh lets deletion finish, and an unreadable window position no longer prevents startup.
- 2027-01-01 The council's second round on #751 found two serious flaws, now fixed. Enter held down on a page pressed OK in the question that page then asked, which could send the form. For some seconds after "Send it", the card said that the form was not sent yet, here and on the phone. Four smaller points are Next 1415 to 1418.
- 2027-01-01 The council's first round on the live page of another computer (#751) is fixed. Shift and Enter, Enter that is held down, and Enter after a click that missed send no form. The second press of a double one does not reach the page under a window that closed, and a form on its way is no longer said to wait, on the phone too.
- 2027-01-01 The words the phone app says in its rows, statuses, site cards and live page have unit tests. They had none, which showed once the tested code of the live page moved out of the app.
