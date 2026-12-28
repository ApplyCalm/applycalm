# Progress

## Now

`main` holds Find jobs (#545 and #546), the X on every browser tab (#548), long lists of jobs read past their first page (#549), the plus that opens a tab of the person's own (#550), Your turn, one page for everything that waits for the person (#551), small repairs (#552 and #553), My profile on the phone (#554) and a CV built with the agent (#555).

In work, each on a branch of its own:

- Look again, for a saved search of jobs (`feat/look-again`).
- A save that no longer blocks another one, and the pages an application left behind (`fix/lock-and-left`).

After them come one answer for the same question in several forms, Find jobs on the phone, followed employers in the same list, a CV file from the phone, and then the release run.

Only the owner can do these: ten real applications, the signing certificates, five testers, and the phone app on a real phone.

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

- 2026-12-28 A CV file picked on the phone stays with the computer it was picked for, one goes at a time, and the phone knows its own file by its checksum. The card says when the phone reads the file, when nothing can be stopped any more and what a first file does.
- 2026-12-28 The computer finishes checking a CV's file from a phone before that phone reads the CV again, so the phone hears what became of it. The CV names the file's checksum, and a late answer drops no other file.
- 2026-12-28 A page stays for ten seconds after the last answer to what a press of the person's sent, so a form can follow its file, also in a tab of an application that left work. Every archive starts its minute, and the page the person types in stays while it is on show (council round 2).
- 2026-12-28 A tab opened after an application left work comes back with it, with what was typed there, and has a minute of its own. A window with something typed stays as the tabs go to another application, and a page whose form goes in parts stays until all of it is sent.
- 2026-12-28 The tabs a person opened in an application, and the windows its pages opened, close a minute after an archive when nobody goes back to it, and those windows stand in no other application's strip any more (Next 1131 and 1132).
- 2026-12-28 Two saves at the same moment, one by the app and one by the agent's tools, no longer freeze the app for five seconds and fail: every transaction on the workspace's file runs to its end before anything else in the app goes on (Next 1134).
- 2026-12-28 A read of a list that a move of its page cut off is no longer noted as an error of the app.
- 2026-12-28 A Stop while the first page of a look again is read closes its tab, where nobody used it.
- 2026-12-28 CodeRabbit's review of the look again: jobs with other driving licences stay two, a long page is never called seen with a part of it unread, a press while a list opens takes its tab, and a Stop closes the tabs nobody used.
- 2026-12-28 The phone gives a CV that exists a PDF or Word file: it shows how far the sending is, can stop it, asks before it replaces a file, says why one was not added, and keeps no copy.
- 2026-12-28 An allowed phone may give a CV a PDF or Word file, in parts that the computer puts together in memory and checks by the rules of its own Add your file.
- 2026-12-28 The notes of the look again stand in their place, after its change of the database got the next number.
- 2026-12-28 An end-to-end test looks again at lists that send themselves to a sign-in, and the test of Try again shows that a second try ran.
- 2026-12-28 The last review of the look again: a list that sends itself to its sign-in no longer ends the look, two lists that share a part are both read to their end, new jobs with no room keep their list open, and a page taken off meanwhile never opens.
- 2026-12-28 The end-to-end test of a click in a list's page says that the browser's bar names the comparison and takes no press.
- 2026-12-28 A look again opens the address the person's yes was for, where a listed one leads to another site.
- 2026-12-28 A job in Find jobs whose application was sent or put away says so, where its row said nothing, and an end-to-end test stops a look again, restarts the app and goes on.
- 2026-12-28 The first review of the look again: each page keeps what was from before, so a look cut short goes on where it stopped, a page the person uses is theirs at once, and one card says which pages could not be read and why.
- 2026-12-28 The look again after its first run in the app: a list that is open loads anew in its tab, a press in the page ends the whole look, and the card for nothing new has the ways on.
- 2026-12-28 Look again at a saved search with one press: each page it was read from opens and is read until it shows jobs from before, a no is remembered, a job on two sites is one row, and the start page says how many jobs are new.
- 2026-12-28 The kept draft of a CV built with the agent has the next number among the changes of the database.
- 2026-12-28 A phone number in Arabic digits reads from its first digit in an answer about a CV, and what was wrong with a year a job ended goes once it is mended (Next 883).
- 2026-12-28 What a CV built with the agent adds to a job kept out of CVs stays out of them and goes to no agent, its review comes back after a start that failed, a job can end in a year the person writes, and Ask me works again after the agent changed elsewhere (Next 883, council round 2).
- 2026-12-28 A question about a CV that holds only blanks is dropped, and spaces around one make it no other question (Next 883, council round 2).
- 2026-12-28 The tests of a CV built with the agent remove their folders as each test ends (Next 883).
- 2026-12-28 A question about a CV is dropped when an address in it goes on with a slash, a question mark or a mark for a part of a page (Next 883).
- 2026-12-28 A CV built with the agent asks again for every page that names no person, takes figures, marks and months only as the text writes them, asks when a job ended, keeps nothing after Start again, and leads on from every stop, failure and empty find (Next 883, council round 1 and the walk).
- 2026-12-28 A question about a CV never asks whether the person holds a passport or the like, never holds a link, and may name a tool such as ASP.NET (Next 883, council round 1).
- 2026-12-28 A begun answer to a question about a CV is still there after a look at another page (Next 883).
- 2026-12-28 “Build it with the agent” makes a CV from a page about the person, a file or their answers, through the import's review, and then asks what is missing (Next 883).
