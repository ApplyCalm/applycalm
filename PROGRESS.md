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

- 2027-01-01 The phone keeps every saved Tailscale address that its list has space for. On a question for several forms, the marked choice is the one that goes out, also with a space typed beside it.
- 2027-01-01 Once the person moves an application back to Applied, its line no longer offers to undo that. A CV does not go back to an application while one of two forms waits for Send it. Downloads with very long names are kept, and the phone keeps the address at which the computer answers.
- 2027-01-01 The end-to-end test of one answer for several forms sets one application at a time. It had failed since the app takes two.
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
- 2027-01-01 After a crash during CV replacement, the app restores the last approved files. An older build leaves unreadable CV drafts intact, a failed queue refresh lets deletion finish, and an unreadable window position no longer prevents startup.
- 2027-01-01 The council's second round on #751 found two serious flaws, now fixed. Enter held down on a page pressed OK in the question that page then asked, which could send the form. For some seconds after "Send it", the card said that the form was not sent yet, here and on the phone. Four smaller points are Next 1415 to 1418.
- 2027-01-01 The council's first round on the live page of another computer (#751) is fixed. Shift and Enter, Enter that is held down, and Enter after a click that missed send no form. The second press of a double one does not reach the page under a window that closed, and a form on its way is no longer said to wait, on the phone too.
- 2027-01-01 The words the phone app says in its rows, statuses, site cards and live page have unit tests. They had none, which showed once the tested code of the live page moved out of the app.
- 2027-01-01 On a second computer the person opens the page of an application of the first one, takes control, fills the form with their own mouse and keys and sends it. A reviewer who had not built it found ten flaws: a sent form is no longer offered again, here and on the phone, and the page ends on "Applied".
- 2027-01-01 On a phone, "Send it" goes away as soon as its form went out. A second click or a key that the person made before the computer said what became of their last one is no longer lost.
- 2027-01-01 The phone's code for the live page moved to `packages/core/src/phone-side/live/` with its tests, so that a second computer can show a page too. Nothing changes for a person.
- 2027-01-01 The two tests of another computer's applications look which app is in front until both languages are done. CodeRabbit found that they stopped after the first.
- 2027-01-01 The council's second round on the CV of another computer's application found one sentence that promised too much. The card now says that a new comment on a change replaces the earlier one on it.
- 2027-01-01 The council's first round on the CV of another computer's application is fixed. An open file gives way to a line once the CV changes there, a comment that was not sent keeps "Try again" off, and a CV that was removed there is never replaced by another without a word.
- 2027-01-01 On a second computer the person picks the CV for an application of the first one, or skips the job. They turn the changes to the CV on and off, comment on them, see the file's pages and approve it, and read the latest steps. Only the live page is still missing there.
- 2027-01-01 The phone's code that gets the pages of a CV as pictures moved to `packages/core/src/phone-side/`, so that a second computer can show them too. Nothing changes for a person.
- 2027-01-01 The council's second round on another computer's applications (#749) is fixed: a second code changes nothing while the first computer asks, quitting waits until no key of an unfinished pairing is on the disk, and coming back to the window tries no failed code again.
- 2027-01-01 The council's first round on another computer's applications (#749) is fixed: a press lost with the connection locks no field, a closed posting says so, Cancel and quitting end a pairing at once, the computer hangs up before it sleeps, and the phone is told in time of what nobody at the second computer sees.
- 2027-01-01 Fixed what a design review found on the pages of another computer: an answer can be written while that computer is away, Mark as applied says where the application went, a pairing shows that it waits, and the cards name the computer where a saved answer is kept.
- 2027-01-01 ApplyCalm on a second computer can open the applications of the first. The person adds it in Settings, under Phones and computers, and its page lists what waits there. From it they answer the agent, confirm a site, stop or start the agent and mark an application as applied. The CV cards and the live page are not there yet.
- 2027-01-01 A press on another application's card tells whether the other computer took it, and an answer of that computer without a value reaches the page. Such a page would have said that it was still sending.
- 2027-01-01 The desktop app can connect to ApplyCalm on another computer as a phone does, by that computer's code, and keeps its own key for it. No page shows it yet.
- 2027-01-01 A phone, or another computer that stands for one, can say that nobody is looking at it (setLooking). It then no longer keeps notifications from a phone whose app is closed.
- 2027-01-01 The phone's rules for an open application, its presses, the line and what waits are shared code in `packages/core/src/phone-side`, so the desktop can use them for another computer.
- 2027-01-01 The phone's code for its connection to the computer moved from the phone app to `packages/core/src/phone-side/`, so that a second computer can use it too. Nothing changes for a person.
- 2027-01-01 The council's two rounds on Pi's own setup found thirteen faults, all fixed. ApplyCalm's token now comes in a file that goes as it is read, a change of a file asks alone, the cards of a script go with it, and a typed list of tools keeps the person's servers. Next 1403 and 1404 hold what is left.
- 2027-01-01 Pi can run with the person's own setup too, the last of the seven. Pi has no permission requests, so ApplyCalm's extension asks before each command, change of a file and tool of theirs, and runs what the card showed. The real Pi 1.12.0 did so with a made-up setup and a scripted model. No real AI has asked yet.
- 2027-01-01 CodeQL leaves the four kinds of tests folder out on a pull request, which hold half of the code. It reads them on main and every Monday. On this Mac that takes 103 seconds in place of 242.
- 2027-01-01 The coverage job fails when the report of a part is missing, and reads none from the checkout. It has four parts now.
- 2027-01-01 GitHub runs the check in six parts and the coverage in three, each on a machine of its own. The jobs check and coverage pass only when every part did.
- 2027-01-01 Two tests that wait for a long question to be read had the 10 s limit, and one went over it on a busy GitHub computer and failed the test after it too. They have the 120 s of the other long reads now.
- 2027-01-01 GitHub's `check`, `coverage` and `analyze` jobs leave the design pictures out of their checkout, which are 437 of its 476 MB. No check reads them.
- 2027-01-01 `bun run test` takes 121 seconds on a busy Mac in place of 239. The desktop's storage tests share five processes and the core package's share two, on GitHub and in its coverage job too.
- 2027-01-01 Two tests no longer fail by chance on a busy machine. The test of a switch turned off and on holds the server's answer until both presses are in. The two speed tests of the fields under a heading are four, one for each kind of page, each with the limit on the whole time that two kinds shared before. GitHub's machines had gone over it by up to a third. Long pages are compared with short ones at least as strictly as before.
