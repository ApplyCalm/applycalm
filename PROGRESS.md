# Progress

## Now

`main` holds Find jobs (#545 and #546), the X on every browser tab (#548), long lists of jobs read past their first page (#549), the plus that opens a tab of the person's own (#550), Your turn, one page for everything that waits for the person (#551), small repairs (#552 and #553), My profile on the phone (#554), a CV built with the agent (#555), Look again for a saved search (#556), a save that no longer blocks another one (#557), a CV file from the phone (#558), one answer for the same question in several forms (#559), the new jobs of followed employers in Find jobs (#560), Find jobs on the phone (#561), a window of `desktop:dev` that draws the app again (#562), an agent picker with a Done button (#563), read-only boxes that are filled or named (#565), the release check that runs on this Mac (#567) an agent that hears when a box changed what it typed (#573), a CV attached by a button that only takes a file (#574) and a name box as on an ID that only its placeholder names (#575).

In work:

- Lists a page draws. #589 keeps what the person picks in a select2 list out of the agent's read. Branch `fix/beside-list-words` does the same for react-select and Ant Design, and waits for its merge. Then branch `fix/option-tips`: an option whose page keeps its words a second time in a hidden tip can be picked.

- The findings of the code audit of 29 December, one pull request for each group of bugs. #579, #583, #584, #587, #588, #591, #592, #594, #596, #598, #601, #602, #603, #604 and #605 are merged: files of packs and CVs that no longer matched what the app says of them, answers that went out in an older draft, found jobs that were lost, the dates and words of a CV read from a page or from answers, also where they contradict each other, what a site's answer to a form says, how the app reads the links of jobs and forms, the words of a CV, an email and a models menu, backups that are whole, one answer for several forms, answers that come late, small faults of CVs, the jobs of followed employers, the questions and pages of Find jobs, and how a turn starts and ends. In review now: the words of a posting and of a form that is saved. Next come late answers of the page, the page of Usage and prices, moves between applications, the lists of Find jobs, and the states and times the phone shows.

After it come picking a day in the calendar a page draws (Next 1193) and the open boxes of the roadmap that need nothing from the owner.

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

- 2026-12-29 Postings and forms, from the code audit: a paragraph a posting hides ends where the next block begins, so the job's words after it count, and a line that says the job is closed is found also where the page breaks it in two. A form of My profile that is being saved takes no words that its end would drop, and gives the focus back when the save fails. Your turn shows its questions also when more than 1,000 applications wait (R012-15, R012-16, R019-61, R014-08).
- 2026-12-29 How a turn of the AI starts and ends, from the code audit: the app starts though a folder of downloads cannot be read, and keeps the other files and that one for the next start. A deleted job's files go even then, and a downloads folder that is a link goes without what it leads to. Each turn asks only the jobs that share the browser's tab and still exist for their held forms. Two requests of one job that end at the same moment no longer leave the person's comments unsaid. A model of Pi, a command line tool or OpenCode picked again keeps the tool's own reasoning level.
- 2026-12-29 Find jobs, from the code audit: one press on Look again asks three questions in all and compares every job with one AI, also when Settings change meanwhile. A yes to one search's question leaves that of another, a look stays done when its notice could not be shown, and a page whose card is passed over, whose search goes or whose yes could not be saved is let go of.
- 2026-12-29 Followed employers, from the code audit: a round of the scout that stops by itself is reported in place of being lost, and a Stop that ends in the middle of a round sends no request for that employer any more. Of two follows of one employer at once, only the one that added it offers the undo. A list of more than 2,000 jobs says that it is too long also where some of them are hidden, in place of being cut off without a word (R010-20 to R010-23).
- 2026-12-29 CVs, from the code audit: a CV can be saved with as many skills as a file or the profile may give it, and one that is full offers no more to add. A change of a CV's letters is tried again after a font file could not be read. After a restart the CV page says that its answers were sent only when they went to the AI, also through Try again on the import page, and no longer when the run stopped before that. A CV with very many skills no longer holds the app up as a removed job takes its skills along (R017-07, R007-29, R007-31).
- 2026-12-29 Late answers, from the code audit: a press on a form's address opens no form of another site when the address changed while it was looked up, a close that was called off no longer ends the next one, and a draft that could not be written no longer stops the later ones. An application whose Try again waits for its turn is not settled for its rest. A job from another app that failed half way leaves nothing in the list, and a search whose Remove failed keeps the agent picked in it (R007-32, R013-02, R013-14, R009-10, R011-09, R077-17, R018-09).
- 2026-12-29 Your turn: an answer for several forms stays with the forms and the words it was for. Words for forms answered elsewhere no longer come up for new ones, Save goes with the words it was chosen for, and nothing beside an answer that goes again can be changed until it is there. When the questions could not be read after an answer, the page says so and has Try again (code audit R021-28 to R021-32, R021-34 and R021-36).
- 2026-12-29 After Submit, a page that thanks the person but also tells of a problem with the sending, of a sending that still runs or of steps to come is no receipt any more, in English, Arabic and the 34 other languages. A problem that may come, as in "If you have a problem, write to us", denies nothing (the rest of code audit P18 and P19). The council read it twice, and the fixes after the second round were read by the agent alone.
- 2026-12-29 Backups, from the code audit: an export has a backup's name only once it is whole, an application deleted meanwhile is in it with its files or not at all, and a text that was refused stays out. A restore finds the folders of a Windows backup, says which jobs have no text and refuses two applications in one folder. A second damaged settings file no longer takes the place of the first. The council read it in four looks. A delete waits for a running export (Next 1223), and four rarer cases are Next 1224.
- 2026-12-29 The review of a CV built with the agent asks when a job ended whose end stands before its start, also where the page writes both dates. The month of a range, as in "2008-11 to date", is no longer read as the year 2011. A page and answers with many entries can be saved, and the CV opens again.
- 2026-12-29 The read hides an answer in a drawn list also where a group asks the question, where an input in the list is named by its value, and where the answer reads as a question of its own, as a savings account does. What stands in an option keeps its name, so none tells the choice. Found by the council's second look.
- 2026-12-29 The read asks the page about each part of a drawn list before it hides its name. An empty list no longer reads as filled for its button or its prompt, and an answer shows no more where the list and a part of it have the same name, or where only a picture tells it. Found by the council.
- 2026-12-29 What the person picks in a list drawn by react-select or Ant Design, as Greenhouse's forms have them, stays out of the agent's read, also in the field's own name, in a chip and its button, in an open list and in what the page tells a screen reader. It stood as plain text beside an empty field. A hint, an error and a prompt stay on show.
- 2026-12-29 What the person picks in a list drawn by select2, as their year of birth or their bank, stays out of the agent's read. Its answer is only a name, of a part inside the list or of the list itself, and the read hid none of these.
- 2026-12-29 A contact line of a CV starts from the side of its first letter in any alphabet, such as Cyrillic or Japanese. A models menu that is full of models its provider no longer lists drops the oldest of them, so a change of it is saved again.
- 2026-12-29 The guard judges a slider's number as the browser rounds it too, so no card number passes it on a slider of sixteen digits (CodeRabbit on #581).
- 2026-12-29 The agent chooses in a list drawn by select2 or Chosen: one named by its own answer alone is found again by the words inside it, which the guard judges, and an option that shows nothing of a click for half a second gets the mouse's button. The saved French form `ernest-turc` fills 5 of 5 required fields (`mouse-lists`).
- 2026-12-29 A Word CV writes Arabic digits that stand alone, such as a phone number, in their own direction. When an email is too long for a mail link, the page says that all of it is copied, the subject too. A language the app has no words for keeps its own digits, and a models menu longer than 500 can be saved (code audit P27 to P31).
- 2026-12-29 A receipt on a page counts as one only where no question, step or error beside it speaks against it, in any writing: a full-width question mark, "3/10" in another language, a sign-in error and an Urdu sentence that something remains (audit P17 to P20).
- 2026-12-29 The agent picks an option by the words a person sees, where its page keeps them a second time in a hidden tip, as SmartRecruiters' City list does. An option keeps its name while a tip opens, a tick shows or its list is filtered, and two that look alike are told apart by the words their page hides. The saved SmartRecruiters form fills 6 of 6 required fields, up from 5.
- 2026-12-29 A CV that goes with the last application that used it leaves no copy in an export that holds its file and not its row: the delete's rows and files are one step for an export, as the removal of a CV is (council on #579, second round).
- 2026-12-29 An export holds a change of a CV's file back only while it copies the database and the CV files, not for its whole length, and a CV removed as it begins leaves no file without its row in the copy (council on #579).
- 2026-12-29 A phone asks about a form that left after its posting closed too, as the computer does, and an end-to-end test now sends words typed after a late form was ticked through Try again (council on P03 to P08).
- 2026-12-29 A search keeps a new job whose title is the old one of a listing that changed. An application gets a folder where another's name takes both of its names, and a job title with a line separator no longer makes its text unreadable (code audit P05, P07 and P08).
- 2026-12-29 A form that a site takes after its posting closed asks the person instead of moving the application to Applied, and a page closed under a ready form is noted whatever the agent wrote (code audit P04 and P06).
- 2026-12-29 An answer to a question that several forms share also goes to a form that joined later. Trying again used to send that form the older answer (code audit P03).
- 2026-12-29 An export no longer lacks the file of a CV that is removed or gets another file while it runs. Those steps wait until the copy is made (code audit P01, Next 548).
- 2026-12-29 A pack or an email draft whose file cannot take its place is not kept as ready any more, and the agent can try again (code audit P02).
- 2026-12-29 A CV built with the agent keeps only what the text says where it says it: C++ no longer proves C, a job's name proves no skill, and a date in numbers keeps its own year. An end year before the start is no choice any more, and a skill with a comma stays one when its entry is edited (code audit P09 to P15).
