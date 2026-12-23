# Progress

## Now

Finish the [roadmap](./docs/ROADMAP.md) (the owner, 2026-12-22). Until the app is built the agent merges everything, rule 31 too. In work: `original-cv`, `waiting-line`, `own-setup-approvals`, `phone-pictures`, `any-language-guard`, `any-language-forms` and `phone-app`. `phone-press` comes after `field-picker`. The roadmap says under each open item what is missing. Next action: merge each as it finishes, then start the next set in `dist/finish/STATE.md`.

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

- 2026-12-24 Keep a pick with its own application, leave the outline out of the kept picture, and tell fields of one name apart in the row and the chips.
- 2026-12-24 Name a field a person points at by its question and heading, never by its value, and say it is gone when the match isn't certain.
- 2026-12-24 While a person points at a field, no press of theirs reaches the page or releases a form, even while the agent types.
- 2026-12-24 The layout check lets the exact text `button: "left"` pass, the debugger protocol's name for the main mouse button (the owner).
- 2026-12-23 Press the pointing button in the browser bar, pick fields and send them as chips with a message.
- 2026-12-23 Find the fields a person pointed at again when the turn starts.
- 2026-12-23 Keep the fields a message points at, and tell the agent which they are or that one is gone.
- 2026-12-23 Point at a field of any page by mouse or keys, and the page hears nothing of it.
- 2026-12-23 A last read of the phone's calls found two small gaps, items 513 and 515 of next.md. Neither can submit anything.
- 2026-12-23 Tell a phone which waiting things only the computer answers: a form in the tab, a helper's question, the AI provider and the first CV.
- 2026-12-23 A phone's Try again asks who has the tab again once the turn at work made way. It starts nothing when that turn handed over a form or a page, or the person used the tab as it stopped, and a refused turn leaves Try again on the computer.
- 2026-12-23 Fixed: the note that a turn did not start could wipe out the note that a form waits for Send it, when both were saved at the same moment.
- 2026-12-23 Refuse a phone's Try again while the person has the tab or a form waits for Send it, asked again just before the turn starts, and refuse a phone's new calls once the app quits.
- 2026-12-23 When the person removes a phone, the turns that would follow from its calls do not start, the computer offers Try again for what it had chosen, and its waiting move leaves the person's own alone. The CV switches moved on a phone show on the computer at once.
- 2026-12-23 Say in the Allow question that a phone can replace saved answers and how to remove it, and send a phone only the lines of a CV that change.
- 2026-12-23 Let an allowed phone answer what waits on the person: one list of calls through the desktop's own functions, a short view of an application and the "Needs you" list. A phone cannot submit or delete an application, or change the profile or settings.
- 2026-12-23 The calls that a phone will share with the desktop's page know who asks, and do nothing more for a phone once the person removes it. One list names them, and a phone gets a short view of an application.
- 2026-12-23 Fixed: deleting an application while its page still loaded showed an error and could leave its other tabs open. A test of the browser failed at GitHub from the same cause.
- 2026-12-23 Fill forms in ten languages from end to end on made-up sites, with the lists, phone codes and dates of those countries. A search also matches words in Chinese, Japanese and Thai.
- 2026-12-23 Tell the agent that a form and a job search may be in any language and from any country.
- 2026-12-23 Print a CV's headings in its own language, in 34 more. Save a Word copy of every CV whose PDF loses letters, as in Hebrew, Hindi, Japanese and simplified Chinese.
- 2026-12-23 See in 34 more languages that a page says an application arrived. Any doubt in the page's words still leaves it to the person.
- 2026-12-23 Find a question's words on a form in 34 more languages, past marks, "Choose" lines and the names of a date's parts.
- 2026-12-23 Save an answer the agent drafted in the language the draft is in. An English draft on a German form was saved as German.
- 2026-12-23 Fixed: a test of a phone let in late looked before the computer had seen the phone go, and failed at times on a busy machine.
- 2026-12-23 Fixed: the test of a PDF's preview waits for its two workers to end, where it looked a moment too early.
- 2026-12-23 Fixed: the test of what the page may call missed the calls of the job scout. The compiler now refuses a list that leaves one out.
- 2026-12-23 Show in the sidebar and in a notification that a helper waits for a yes, name the place a Codex helper sends to, hold a question to a model in the box until its helper starts, keep a helper asked during Stop within reach of Stop, and follow the feed as the message box shrinks, after a designer and the council's second round.
- 2026-12-23 Send nothing with Enter while the @ list is open, list starred models first, keep Stop beside Ask a helper, and give a message that could not go back with its own model.
- 2026-12-23 Keep a helper the person asked for private from the application's agent, name the place a yes to Codex covers and read it again before the text goes, end every helper with Stop, and count five helpers for an application, after the council's first round.
- 2026-12-23 Test an application that moves from Codex to Claude Code in the middle, whose next turn gets the record, the answers and the messages, and say in ARCHITECTURE §3.7 how a change of agent works.
- 2026-12-23 Type @ in the message box to ask a helper on any model of the agent menu. Its row in the feed names the provider and model, and a helper that needs the person's yes asks for it there.
- 2026-12-23 A helper can run on another provider or model of the agent menu. The app asks the person before a provider gets an application's details for the first time, and the person can ask a helper themselves beside the turns. The page has no controls for either yet.
- 2026-12-23 Let `ac_delegate` name a provider, a model and a reasoning level, and tell the agent when a helper waits for the person's yes.
- 2026-12-23 Name the provider and model that did a helper's work, in its row and in the application's record, and keep in the store that a helper waits for the person's yes.
- 2026-12-23 Shorten the words about a job's link, so its notice and the bookmark say what is lost and what to press.
- 2026-12-23 Move the handlers of the settings out of main.ts, which had reached its line limit.
- 2026-12-23 Keep a tab from taking the keyboard from a job's link until the person presses.
- 2026-12-23 Keep what is typed in Settings when a job's link comes, let a job wait while a message is being sent, and say when the bookmark could not be copied.
- 2026-12-23 Start the app again without the job's link after a restore.
- 2026-12-23 Let a job's link wait while an application or unsaved words are open, keep the first address that waits, and take the keyboard before the window comes forward.
- 2026-12-23 Offer a bookmark in Settings that opens a job's page from the person's usual browser in ApplyCalm.
- 2026-12-23 Put a job's address from a link outside the app in the box of a new application, where it waits for Send.
- 2026-12-23 Add the encrypted connection between a phone and the computer: the handshake, checked against published Noise vectors, whole messages in order, what each side may say, and the one-time code. Nothing uses it before Phones in Settings.
- 2026-12-23 Add Phones to Settings, where the person turns Phone access on, adds a phone by a QR code and its six digits, and removes it, over an encrypted connection between a phone and the computer. A restore empties the list of allowed phones, no agent tool reaches it, the page never shows a phone as connected once it has gone, a second connection of a phone gets in when the newer one leaves, and the page says when Off was not saved or a port is taken on one network. The page says that the phone app is not out yet, and the phones stay connected when a new port cannot be saved.
- 2026-12-23 An agent that starts to forget things in a long thread moves to a fresh one at once (the owner).
- 2026-12-23 Mend what the council found in the job scout: a list of another employer's jobs is unreadable, a job taken down starts nothing, a hyphenated Arabic title matches, and a list never read says which jobs will be new.
- 2026-12-23 Fixed: a search lost the words a person sent in the very moment they cleared the older ones.
- 2026-12-23 Test the followed employers in the real app, in both languages and appearances.
- 2026-12-23 Follow an employer and see the jobs its public list adds, under Applications, with words to limit them, Start and Dismiss.
- 2026-12-23 Read a list whose jobs are all hidden as empty, and find a word after a hyphen in a job's title.
- 2026-12-23 Read the public job lists of followed employers about once a day, one at a time, and keep what is new.
- 2026-12-23 Keep the employers a person follows and the new jobs of each one's public job list, for the job scout.
- 2026-12-23 Give the message box the keyboard after "Send and go to next", and keep the person's name whole beside an undo in a narrow sidebar.
- 2026-12-23 Copy a drafted answer and a sign-in code through the main process, as the page may not write to the clipboard.
- 2026-12-23 Copy through the main process, as the app's page may not write to the clipboard, and mend five smaller faults a review found, most of them in undo and rename.
