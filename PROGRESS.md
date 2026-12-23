# Progress

## Now

Finish the [roadmap](./docs/ROADMAP.md) (the owner, 2026-12-22). Until the app is built the agent merges everything, rule 31 too. In work: `original-cv`, `phone-link`, `waiting-line`, `helper-models`, `field-picker` and `own-setup-approvals`. `phone-press` waits for the owner. The roadmap says under each open item what is missing. Next action: merge each as it finishes, then start the next set in `dist/finish/STATE.md`.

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

- 2026-12-23 Shorten the words about a job's link, so its notice and the bookmark say what is lost and what to press.
- 2026-12-23 Move the handlers of the settings out of main.ts, which had reached its line limit.
- 2026-12-23 An agent that starts to forget things in a long thread moves to a fresh one at once (the owner).
- 2026-12-23 Mend what the council found in the job scout: a list of another employer's jobs is unreadable, a job taken down starts nothing, a hyphenated Arabic title matches, and a list never read says which jobs will be new.
- 2026-12-23 Fixed: a search lost the words a person sent in the very moment they cleared the older ones.
- 2026-12-23 Test the followed employers in the real app, in both languages and appearances.
- 2026-12-23 Follow an employer and see the jobs its public list adds, under Applications, with words to limit them, Start and Dismiss.
- 2026-12-23 Read a list whose jobs are all hidden as empty, and find a word after a hyphen in a job's title.
- 2026-12-23 Read the public job lists of followed employers about once a day, one at a time, and keep what is new.
- 2026-12-23 Keep the employers a person follows and the new jobs of each one's public job list, for the job scout.
- 2026-12-23 Keep a tab from taking the keyboard from a job's link until the person presses.
- 2026-12-23 Keep what is typed in Settings when a job's link comes, let a job wait while a message is being sent, and say when the bookmark could not be copied.
- 2026-12-23 Start the app again without the job's link after a restore.
- 2026-12-23 Let a job's link wait while an application or unsaved words are open, keep the first address that waits, and take the keyboard before the window comes forward.
- 2026-12-23 Offer a bookmark in Settings that opens a job's page from the person's usual browser in ApplyCalm.
- 2026-12-23 Put a job's address from a link outside the app in the box of a new application, where it waits for Send.
- 2026-12-23 Add the encrypted connection between a phone and the computer: the handshake, checked against published Noise vectors, whole messages in order, what each side may say, and the one-time code. Nothing uses it before Phones in Settings.
- 2026-12-23 Give the message box the keyboard after "Send and go to next", and keep the person's name whole beside an undo in a narrow sidebar.
- 2026-12-23 Copy a drafted answer and a sign-in code through the main process, as the page may not write to the clipboard.
- 2026-12-23 Copy through the main process, as the app's page may not write to the clipboard, and mend five smaller faults a review found, most of them in undo and rename.
- 2026-12-23 Send a message with Cmd or Ctrl+Enter while no agent works, and open the next application that waits on the person.
- 2026-12-23 Copy a message from the feed, and an application's ID from its menu.
- 2026-12-23 Rename an application in the sidebar, from its menu or with F2, and leave the job's employer and role as they are.
- 2026-12-23 Undo archiving, settling, snoozing, unpinning or moving an application from the sidebar or with Cmd or Ctrl+Z.
- 2026-12-23 Scroll to Try again in the picture test, as a message the agent has not read yet now ends the feed.
- 2026-12-23 Wait with a search on a page until its tab has a size, so a page that was only just opened never stays at 0/0.
- 2026-12-23 Press a letter, and no longer Shift alone, where the form test expects the person to take the tab.
- 2026-12-23 Name a due reminder's button by what it does, tick the day already set in the row's menu, and say in Settings that Notifications decides how a reminder shows.
- 2026-12-23 Keep one follow-up reminder for each Applied application, as a day of the person's calendar that ends when the application moves on.
- 2026-12-23 An application that becomes Applied gets a follow-up reminder a week later, and the app tells of it once with a notification that names no company or role
- 2026-12-23 Follow-up reminders have their screens: a mark on due rows, a line on the record, menu commands and a setting.
- 2026-12-23 Mark the words a search is told after a clear as read, so the person can clear them too.
- 2026-12-23 Find a command in the "/" menu by the start of its name alone, say there what the agent stops reading, and show in full ink that a cleared search needs its words.
- 2026-12-23 Tell a job search after a clear only the first message sent since, never a note that waited or a later one.
- 2026-12-23 A helper in the feed stands on the side of a clear it started on.
- 2026-12-23 Leave the draft after the caret alone when the person picks /clear.
- 2026-12-23 Tell no later turn, job search or handover brief what the person cleared, however late a message is read and whatever the clock says.
- 2026-12-23 Start fresh with the agent by /clear, from a menu that "/" opens in the message box. The feed keeps every message.
- 2026-12-23 Keep the moment the person clears an application's messages, and tell later turns nothing said before it.
- 2026-12-23 Hold the person's Stop on one helper while another one is still starting.
- 2026-12-23 Keep the answer of a helper that finished just before its agent's turn ended.
- 2026-12-23 Keep the person's Stop on a helper when the app could not save how it ended, show a notice when the Stop itself is not saved, and leave an agent that never ran out of the record whatever the person does later.
- 2026-12-23 A folded run hides its helpers that are over, and Stop on a helper is a red square level with its task.
- 2026-12-23 Read a waiting step of the agent out before a helper's end, where the end dropped it.
- 2026-12-23 Say when the app's quit cut a helper off, why one failed and when its end was not kept, and leave agents that never ran out of the record.
- 2026-12-23 A helper stopped while it starts makes no folder and sends nothing to its AI.
- 2026-12-23 Hold the person's Stop on a helper that is still starting, and let one that was not saved fail.
- 2026-12-23 Show each helper an agent asked in the feed with its own Stop, list who worked in the record, and tell a screen reader of a helper's end.
- 2026-12-23 Let a scripted call in a test wait for the person to act.
- 2026-12-23 Keep what a helper was asked and how it ended, and let one be stopped while its turn goes on.
- 2026-12-23 Give the app clean greys, an orange accent and colours for statuses and companies, and draw the agent picker as T3 Code does.
- 2026-12-23 Keep the saved reasoning level when the set-up keeps its model, and call a level lost only when the tool named the levels without it.
- 2026-12-23 Show every line of a CV template on its card, on ordinary screens too.
- 2026-12-23 End every wait inside a page with what the page saw, and listen for a press before a test makes it.
- 2026-12-23 Choose the reasoning level of Claude Code, Antigravity, Grok Build, Kiro and OpenCode in the agent picker, in Settings and for a job search.
- 2026-12-23 Delete OpenCode's session when it refuses a reasoning level, and list Grok Build's models when its levels can't be read.
- 2026-12-23 Pass a reasoning level to Claude Code, Antigravity, Grok Build, Kiro and OpenCode, and read each model's levels from the tool.
- 2026-12-23 Add the encrypted connection between a phone and the computer, checked against published Noise vectors, the table of allowed phones, which a restore empties, and the listener that lets a phone in once the person allows it. A test shows that no agent tool reaches them. Nothing starts it before Phones in Settings.
- 2026-12-23 End a turn of a stand-in tool after 10 seconds when the words sent to it never arrive.
- 2026-12-23 End a test of words sent to an agent after 20 seconds when the words never arrive.
- 2026-12-23 Keep how a turn's own tools end it in a file of its own, as the file it was in had grown past its limit.
- 2026-12-23 Keep a finished turn finished when Antigravity cancels a second message unread.
- 2026-12-23 Queue a message with Shift too when the agent at work takes no words.
- 2026-12-23 Keep every file of a queued message when one of them can't be removed.
- 2026-12-23 Explain in the contributor guide what each job asks for and how a change gets merged.
- 2026-12-23 Take the pictures of waiting messages again, with the changed words, the narrow pane and the new shortcut.
- 2026-12-23 Leave the bubble of a message the agent has read at the size it had, and keep a waiting one within it.
- 2026-12-23 Queue a message with Shift too where Cmd or Ctrl with Enter sends, and list the key in Settings.
- 2026-12-23 Tell the next turn what was read after a handoff as new.
- 2026-12-23 Count words as read by Antigravity only when their own prompt ends.
- 2026-12-23 Tell a turn only the pictures of messages it took.
- 2026-12-23 End a Claude Code turn that is cut off with no words waiting.
- 2026-12-23 Wait up to two seconds for Kiro's answer about words sent as its turn ends.
- 2026-12-23 Start a Claude Code turn once however often it lists its tools.
- 2026-12-23 Keep a message queued when its files cannot be removed.
- 2026-12-23 Say more plainly what a waiting message waits for, with the shared small button.
- 2026-12-23 Keep pictures of messages the agent has not read and of words sent to a turn at work.
- 2026-12-23 Send a message into the turn at work from the message box or the queue, and show when the agent has read it.
- 2026-12-23 Send the person's words into a running Codex turn, and count them only once Codex lists them.
- 2026-12-23 Let Claude Code, Kiro, Antigravity and Pi take the person's words while a turn works.
- 2026-12-23 Mark a message the agent has not read yet, and let the person change it or take it back until a turn reads it.
- 2026-12-23 End a run whose first page a crash cuts off on its way, so it opens nothing again by itself.
- 2026-12-23 Take the tab with every move but Reload once a crash ended the turn, and keep it the person's when the app closes then.
- 2026-12-23 Let Reload after a crash open only an address that ApplyCalm itself opened, so a form that waits in a new tab stays held.
- 2026-12-23 End what a Send it lets a page go on sending when that page crashes.
- 2026-12-23 Leave another job's run alone when a page crashes, keep a question open through a Reload, and take the blank window away under the box of a failed start.
- 2026-12-23 Set what happened apart from what to do in the crash messages, say what to do with no copy, and quit first on data from a newer version.
