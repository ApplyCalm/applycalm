# Progress

## Now

Finish the [roadmap](./docs/ROADMAP.md) (the owner, 2026-12-22). Until the app is built the agent merges everything, rule 31 too. In work: `waiting-line`, `phone-pictures`, `phone-live-tab`, `composer-extras` and `ask-each-step`. `phone-press` is ready and merges together with `phone-pictures` and `phone-live-tab`. The roadmap says under each open item what is missing. Next action: merge each as it finishes, then start the next set in `dist/finish/STATE.md`.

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

- 2026-12-24 What a person says on a phone is kept at once and its turn waits in the line. As it comes, the app asks whether that phone is still allowed, also after a restart, and what they pressed at the computer since stays theirs. A page whose form was held keeps its tab until they are done with it.
- 2026-12-24 The waiting line keeps which phone asked for an application's turn, and an application joins it whole or not at all.
- 2026-12-24 An answer, a Hand back or a delete that comes as the line is read keeps its place in it, and the line says what makes room also while another application works.
- 2026-12-24 The waiting line can be read while the store is busy with a write, and a line that can't be read leaves the applications in the sidebar.
- 2026-12-24 Stop pressed while a Hand back is saved leaves the application as it was, and tests of an approval beside another job expect the line.
- 2026-12-24 Start now over the message box looks off while no more filled forms can stay open.
- 2026-12-24 The line says what makes room once too many filled forms are open, and starts the next application only after a deleted one's pages are closed.
- 2026-12-24 The waiting line goes on after the disk failed, keeps a Settle, Snooze or Send it pressed as a turn starts, and a Hand back that waits gives the agent only the page it was pressed on.
- 2026-12-24 Tests of two applications press Start now where they need both turns, and expect the first form to stay in its own tab.
- 2026-12-24 Ask whose tab it is where a form is held, so the person's own Submit, a refused form and a download stay with their application.
- 2026-12-24 Keep a page the person uses theirs while its application joins the line or is about to start.
- 2026-12-24 Prepare several applications one after another: the next ones wait in a line in the sidebar, and a filled form stays as it is.
- 2026-12-24 Keep a filled form in a tab of its own while the next application runs.
- 2026-12-24 Keep the line of applications that wait for their turn in the workspace.
- 2026-12-24 Made the guard's word lists of 38 languages quick to load and to read. A text is compared only with the phrases whose first letters it holds, and each of a field's words is read once. No answer of the guard changed.
- 2026-12-24 Stop sending a CV's own file once an entry it holds is changed or kept out of CVs, also when the CV of ApplyCalm does not show that entry. The CV's page names the file that goes as soon as another template is chosen. A phone no longer names the person's file when the form took ApplyCalm's Word file. The memory a chosen CV file takes is now the size of the file.
- 2026-12-24 Keep the file a person added a CV from, and send employers that file as it is while the person keeps no change to the CV and My profile holds its words. Keep the old file until a new one is saved. Remove a file no approval names. Restore a file under the name its approval gave. Tell the agent which file types a form's file field takes when ApplyCalm knows them all. Show the CV opened last. Say whose file goes on the ready card, the record and the approved CV. Let a phone hear that file's name and approve it, or hear why not.
- 2026-12-24 Fixed what three reviewers found in the guard's languages: a step's button counts only by its whole name, ordinary answers and short names no longer count as commands or ID numbers, a private field stays the person's when its page renames or redraws it, and no option that sends an account number is picked. Lists for Azerbaijani, Estonian, Latvian and Lithuanian. A bare "Pincode", "BI" or "CI" is the person's on every form, and so is an answer button named "Fine".
- 2026-12-24 Let the agent fill labels that mix Latin letters with Japanese, Chinese, Korean or Hindi ones, or hold the joiner of Persian and Hindi, as the owner chose on 2026-12-23. Private ones among them stay the person's.
- 2026-12-24 Fitted the guard's languages to the forms of ten countries now tested: more words for sending an application in 29 languages, and one list for the words that say how to answer.
- 2026-12-24 Asked for a field's meaning whenever one word of it is unknown, and found card numbers that stand beside other digits or with dots between their groups, after a review of this branch.
- 2026-12-24 The guard's word lists find a private number whose label writes the word for a number short, as "Nº de cuenta" and "Konto-Nr." do, and a tick whose short name sends in every script.
- 2026-12-24 The agent says in English what a field asks when its words are not plainly English or Arabic, and the guard reads that beside the page's own words. No IBAN and no card number goes into any field.
- 2026-12-24 Install the fixed `css-what` and `domutils` with `css-select` 7.0.0.
- 2026-12-24 Move `css-select` to 7.0.0, out of reach of the advisories on two packages it brings to the phone app's icons.
- 2026-12-24 Show a computer the phone could not forget after Cancel, so the person can forget it there.
- 2026-12-24 Add pictures of the phone app, and what its reviewers and designers left for later.
- 2026-12-24 The phone app opens on iOS and Android: scan or paste the computer's code, compare the six digits, see each application that waits, and change the language, the look or forget the computer. Rows open nothing yet.
- 2026-12-24 The computer repeats to each phone what waits every ten seconds, so a phone can tell a computer that went to sleep from one with nothing new to say.
- 2026-12-24 The repository's checks cover the phone app: its types, its coverage, its colours and its icons.
