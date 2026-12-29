# Progress

## Now

`main` holds Find jobs (#545 and #546), the X on every browser tab (#548), long lists of jobs read past their first page (#549), the plus that opens a tab of the person's own (#550), Your turn, one page for everything that waits for the person (#551), small repairs (#552 and #553), My profile on the phone (#554), a CV built with the agent (#555), Look again for a saved search (#556), a save that no longer blocks another one (#557), a CV file from the phone (#558), one answer for the same question in several forms (#559), the new jobs of followed employers in Find jobs (#560), Find jobs on the phone (#561), a window of `desktop:dev` that draws the app again (#562), an agent picker with a Done button (#563), read-only boxes that are filled or named (#565), the release check that runs on this Mac (#567) an agent that hears when a box changed what it typed (#573), a CV attached by a button that only takes a file (#574) and a name box as on an ID that only its placeholder names (#575).

In work:

- Lists drawn by select2, which many WordPress sites use, and lists like them, which pick on the mouse's button and take their name from their own answer. The agent could choose in none of them. Branch `fix/select2-lists`. Both looks of the council are fixed. Next: the pull request, then the merge.

- The findings of the code audit of 29 December, one pull request for each group of bugs. #579, #583 and #584 are merged: files of packs and CVs that no longer matched what the app says of them, answers that went out in an older draft, found jobs that were lost, and the dates and words of a CV read from a page or from answers. Branch `fix/audit-outcome`: what a site's answer to a form says. Next: the merge. After it comes how the app reads the links of jobs and forms.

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

- 2026-12-29 The guard judges a slider's number as the browser rounds it too, so no card number passes it on a slider of sixteen digits (CodeRabbit on #581).
- 2026-12-29 The agent chooses in a list drawn by select2 or Chosen: one named by its own answer alone is found again by the words inside it, which the guard judges, and an option that shows nothing of a click for half a second gets the mouse's button. The saved French form `ernest-turc` fills 5 of 5 required fields (`mouse-lists`).
- 2026-12-29 A receipt on a page counts as one only where no question, step or error beside it speaks against it, in any writing: a full-width question mark, "3/10" in another language, a sign-in error and an Urdu sentence that something remains (audit P17 to P20).
- 2026-12-29 A CV that goes with the last application that used it leaves no copy in an export that holds its file and not its row: the delete's rows and files are one step for an export, as the removal of a CV is (council on #579, second round).
- 2026-12-29 An export holds a change of a CV's file back only while it copies the database and the CV files, not for its whole length, and a CV removed as it begins leaves no file without its row in the copy (council on #579).
- 2026-12-29 A phone asks about a form that left after its posting closed too, as the computer does, and an end-to-end test now sends words typed after a late form was ticked through Try again (council on P03 to P08).
- 2026-12-29 A search keeps a new job whose title is the old one of a listing that changed. An application gets a folder where another's name takes both of its names, and a job title with a line separator no longer makes its text unreadable (code audit P05, P07 and P08).
- 2026-12-29 A form that a site takes after its posting closed asks the person instead of moving the application to Applied, and a page closed under a ready form is noted whatever the agent wrote (code audit P04 and P06).
- 2026-12-29 An answer to a question that several forms share also goes to a form that joined later. Trying again used to send that form the older answer (code audit P03).
- 2026-12-29 An export no longer lacks the file of a CV that is removed or gets another file while it runs. Those steps wait until the copy is made (code audit P01, Next 548).
- 2026-12-29 A pack or an email draft whose file cannot take its place is not kept as ready any more, and the agent can try again (code audit P02).
- 2026-12-29 The agent sets a slider by typing its number. On the saved Teamtailor form a cookie notice kept the focus, so the arrow keys never reached the slider. It now fills 10 of 10 required fields. A number the slider cannot show is refused with the numbers it takes, before the page is touched. Branch `fix/slider-number`.
- 2026-12-29 A CV built with the agent keeps only what the text says where it says it: C++ no longer proves C, a job's name proves no skill, and a date in numbers keeps its own year. An end year before the start is no choice any more, and a skill with a comma stays one when its entry is edited (code audit P09 to P15).
- 2026-12-29 An address with one name given twice matches itself, and a changed filter is no next page of a list. A link pasted on the phone keeps the bracket it ends with. A late answer says nothing of an address typed since, and a pointing that ended reports no failure (code audit P23 to P26 and P36).
- 2026-12-29 A drawn list stays the person's also where its label holds two native ones, where its options stand in the label of another list, and where the native one was found private before (`redrawn-lists`).
- 2026-12-29 A list that a page draws over its native one is left to the person also where only the native one's own name says that it is private. A native list in a part of the page that can be written in no longer keeps ApplyCalm from reading the page. The key that opens a list goes to no field inside a button (`redrawn-lists`).
- 2026-12-29 The space that opens a drawn list is sent to its field, never to a button or to what took the focus, and a list that loads its options as it opens still loads. A drawn list over a native one that asks for the person's own stays theirs.
- 2026-12-29 The guard lets the agent choose in a drawn list that stands in the label of the page's own native list. The saved Arabic form ofoq fills all 8 required fields, up from 7.
- 2026-12-29 Open a list whose field does not say whether it is open by the space, where the arrow key would pick an answer, and wait up to 0.6 seconds for a list that fades to be gone before the next choice.
- 2026-12-29 Pass on nothing of what a page suggests in a text field, so nothing of it reaches the agent once the person has the tab, and leave a read-only field, or one with a list of its own, to the checks of a drawn list. The feed no longer says that the list has no such choice.
- 2026-12-29 The agent types its answer where the browser only suggests some, as in a text field with a list of posts. It used to leave such a field to the person. The saved Indonesian form fills 14 of 15 required fields, up from 13, and the world forms 201 of 215.
- 2026-12-29 The guard also reads the words beside a box when they read the same as the name of the group around it, and the score of the saved forms knows "I do not give consent" as a no. CodeRabbit found both.
- 2026-12-29 A box that moved with its words into another block is read again before a tick. The guard reads all that a page writes in the block, however its lines break, and words off the page name no box. A very long text or words deep inside a page no longer hide the other boxes. The last round of the council found these.
- 2026-12-29 The score of the saved forms takes a box that agrees beside one that does not as one question, and knows more Arabic words that agree. The scores stay the same. The council found this.
- 2026-12-29 A box with no label is safer to tick. The agent presses the words beside it only while it has the tab, on a page with no socket, and while the box still has no label. The guard also reads what a style sheet writes around the words, and words that work as a button, a tab or a menu item name no box. A tick no longer reads as failed when the site answers slowly. The council found these (Next 1204 and 1205 are new).
- 2026-12-29 The score of the saved forms counts each box that agrees to something as a question of its own. The 20 world forms fill 200 of 215 required fields, up from 197 earlier the same day.
- 2026-12-29 The agent ticks a box or radio button that a page hides and draws with words of its own but no label, as many Korean pages do. It presses the words, as a person does, so a box set as a trap stays off, and the guard judges those words. A tick whose page then sends its whole form no longer waits without end. The saved Korean form fills 2 of 2 boxes, up from none (Next 1203 is new).
- 2026-12-29 A name box as on an ID in a group named "Document number", and a text area beside "Nomor", stay the person's, and a very long text beside such a box no longer holds the app up. The last round of the council found these (Next 1202 is new).
- 2026-12-29 A name box as on an ID that its placeholder names stays the person's where the words beside it ask for a number or anything but a name, and the agent's words "full name as on ID card" open no box that asks for a number. A stray space in the placeholder or a Latin "i" in a Cyrillic word no longer keeps the box from the agent. The council found these.
- 2026-12-29 The agent fills a name box as on an ID, as "Nama Sesuai KTP", also where the placeholder is its only name, as the owner chose. It also fills one whose question it gave as "full name as on ID card", which the guard refused before. Such a box with a word such as "Passport" beside it is the person's now, as the spec says. The saved Indonesian form fills 13 of 15 required fields, up from 12.
- 2026-12-29 An upload no longer presses a button that reads "Apply now" and is named "Upload CV" for screen readers only, and gives no CV where the button or the label of the field asks for a photo. Names such as "上传CV" work. The second round of the council found these (Next 1200 and 1201 are new).
- 2026-12-29 An upload presses a button only when each word of its name is one the lists know for giving a file, so "Upload CV and finish" stays the person's. A field for a photo alone gets no CV, and an upload stops at once when the person takes the tab after the press. The council found all three (Next 1199 is new).
- 2026-12-29 The agent attaches a CV by a button that only takes a file, on any confirmed site and in 40 languages, as the owner chose. Many pages make their file field only once such a button is pressed. ApplyCalm presses it as it presses Next, takes the field the page opens, has the guard judge it, and puts the file in. A button that also sends stays the person's. The saved German form fills 14 of 14 required fields, up from 13.
- 2026-12-29 The whole release check passed in one run on this Mac: the Mac and Linux apps started, the Windows one was packed and not opened, and all 259 end-to-end files passed
- 2026-12-29 The council's second look at the box that changed its text: tags and a named format count, an optional box holds nothing up, and a box has five seconds to answer
- 2026-12-29 Once the person takes the tab, an act tells nothing more of the box it typed in. A box still wrong after a second try stops the agent before Next, and it hands over on that page (the council's first look).
- 2026-12-29 The agent hears when a box shows another text than the one it typed, as a mask that makes R$ 40,00 of 4000 does. It reads the page, types the answer once more in the box's own way, and otherwise leaves the field to the person by name.
- 2026-12-29 The release check clears an earlier release before it starts and names the apps it packed and did not open. The guide opens a signed Mac app in another macOS account (the council's second look).
- 2026-12-29 The Windows workflow checks a tag before a job that holds a signing secret starts.
- 2026-12-29 The release check on a Mac stops when a secret for signing Windows is set, as its Windows installer would come out unsigned.
- 2026-12-29 node-forge is 1.5.0, taken before it was three days old as the owner chose, since it closes seven known flaws. Only the phone app's build tool uses it.
- 2026-12-29 The release check keeps the signing secrets to the Mac build alone, starts a Mac app without the person's own variables, leaves a signed one for a person to open, and never puts files together with an installer missing, all from the council's first look. The first whole guard suite on this Mac found two more old tests: an empty tab has no X since tabs can be opened with the plus, and a failed save is now a write the store refuses, as waits for a locked database add up.
- 2026-12-28 The release check builds a tagged release only from the tag's own commit, with no file changed or added, and looks again before it puts the files together. GitHub's fresh copy of the code saw to that before (automatic security review).
