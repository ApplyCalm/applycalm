# Progress

## Now

Finish the [roadmap](./docs/ROADMAP.md) (the owner, 2026-12-22). Until the app is built the agent merges everything, rule 31 too. In work: `crash-recovery`, `original-cv`, `follow-up-reminders`, `helper-cards`, `phone-link` and `phone-press`. The roadmap says under each open item what is missing. Next action: merge each as it finishes, then start the next set in `dist/finish/STATE.md`.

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

- 2026-12-23 End a turn of a stand-in tool after 10 seconds when the words sent to it never arrive.
- 2026-12-23 End a test of words sent to an agent after 20 seconds when the words never arrive.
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
- 2026-12-23 Finish keeping an answer with a file before the app quits, say on the card where its files go, and tidy up after a closed PDF preview.
- 2026-12-23 Fix the five marks of the attachments' screen review.
- 2026-12-23 Read a PDF of a draft in a worker that ends after 15 seconds, and let an unlock that comes too late change nothing.
- 2026-12-23 Leave the names of an answer's files out of answers.json, and read its documents before other answers wait.
- 2026-12-23 Keep every paste and file a person adds while a message or an answer is on its way, and let the Edit menu paste long text as it is.
- 2026-12-23 Attach files and pictures to the answer on a question card, and let the next turn read them.
- 2026-12-23 Ask for a locked PDF's password in the message box, and open it on this computer.
- 2026-12-23 Attach a paste too long for a message as a text file.
- 2026-12-23 Open a sent picture in a preview, and show the pages of a PDF attached to a draft.
- 2026-12-23 Open an agent that is ready, and never the one that failed, from a refused CV import, and give Check again its words.
- 2026-12-23 Tell a screen reader that the form or the site needs the person when the agent hands the tab over, and only the start of a long message or question.
- 2026-12-23 Say what happened and what to do in the errors that needed a terminal, with buttons that install a missing agent, open its page in Settings or open the agent menu.
- 2026-12-23 Tick what is built and tested on `main` in the roadmap, say under each open item what is missing, and name the jobs the branch rules require.
- 2026-12-23 Test what a tab hears of a phone's tap, text and key, which of them let a form leave, and which pictures it gives, with its window hidden, minimized, covered or in view.
- 2026-12-23 Find the hyphenated words of a name in one pass, and count an apostrophe as one letter.
- 2026-12-23 Show the top corner of a CV large enough to read on each template's card, and stop the window scrolling behind the CV's form.
- 2026-12-23 Print Compact's list dots whole, keep a heading with what follows it, and break a name too wide for the page.
- 2026-12-23 Leave a CV's newest template on the page when the save of an earlier choice fails after it.
- 2026-12-23 Describe the three CV templates in the specs, with pictures of each page and of the picker.
- 2026-12-23 Choose a CV's template on its page or in its form, from pictures of that CV in each one.
- 2026-12-23 Keep the template a person chooses for a CV, and print the CVs tailored from it in that template.
- 2026-12-23 Print a CV in one of three templates, Classic, Compact and Modern, as its PDF and as its DOCX.
- 2026-12-23 Leave another job's run alone when a page crashes, keep a question open through a Reload, and take the blank window away under the box of a failed start.
- 2026-12-23 Set what happened apart from what to do in the crash messages, say what to do with no copy, and quit first on data from a newer version.
- 2026-12-23 Say that a browser page crashed, with a Reload that sends nothing, and end the agent's work on it with that reason.
- 2026-12-23 Bring the app's window back after a crash or when it stops answering, and ask the person when it keeps crashing.
- 2026-12-23 Name a damaged workspace or one from a newer version when the app cannot start, and restore a copy from there.
- 2026-12-23 Let the person hide Codex's own model from the agent menu once Settings starts new applications with another agent.
- 2026-12-23 Keep the site in the browser's bar, the facts and a step's arrow in view at larger text, with scroll bars of 6 px as T3 Code's.
- 2026-12-23 Announce the last step of a run that a screen reader missed when it came together with the run's end.
- 2026-12-23 Tick and lock the models that always stay in the agent menu in Settings, say why beside each, and keep both of two changes made at once.
- 2026-12-23 Take only the keys the shortcuts page shows: Cmd+Enter alone sends on a Mac, a comma or a minus counts by what it types, and F6 stops at the browser's bar.
- 2026-12-23 Count Shift, Alt and their like alone as no press, as Cmd and Ctrl, and test that a shortcut the app takes leaves the watch of a sent form on.
- 2026-12-23 Add the Slate, Pine and Plum colours to Settings, and leave custom CSS out because it could hide the guard's questions.
- 2026-12-23 Tell a screen reader what an application needs, and keep the keyboard by the feed when a card loses its button.
- 2026-12-23 Hide and order the models of the agent menu in each provider's page of Settings.
- 2026-12-23 Test that no shortcut the app takes counts as a press in a web page, so no form leaves on one.
- 2026-12-23 Let a row of the Settings list grow with a long name, which the new Keyboard shortcuts row was cut by in longer translations.
- 2026-12-23 Add the fixed set of keyboard shortcuts, list them in Settings and hear them while the browser's page has the keyboard.
- 2026-12-23 Add text size, contrast, motion, time format, the send key and two confirmations to Settings, General.
- 2026-12-23 Type-check the tests of the shared components.
- 2026-12-23 Open a job search's menu clear of its heading, make its agent one full-width field, and show at once on an open record that its search was removed.
- 2026-12-23 Let a job search pick the agent its new applications start with.
- 2026-12-23 Name an application's job search over its header, where a press opens that search.
- 2026-12-23 Group applications by job search in the sidebar, move them between searches, filter the Applications page by one and start a new application inside it.
- 2026-12-23 Keep saved searches in the workspace, each a name and a place in the order, with an application in one at most.
- 2026-12-23 Show a refused call's mark while the turn goes on, and check the Codex folder after the old yes to an email is taken back.
- 2026-12-23 Name the button that stops asking Codex for what it does, and make each account's initial easy to read in the agent's menu.
- 2026-12-23 Mark a refused or failed step in the detailed activity, and say when the page showed no sign of keeping an answer.
- 2026-12-23 Close find on page when the site changes the page in place, and leave it out of More while no page is on show.
- 2026-12-23 Take back the yes to a Codex account's email and plan in the main process at each sign-in and sign-out, and drop hidden ones from memory.
- 2026-12-23 Count the find shortcut pressed in the page, and Cmd or Ctrl alone, as no press there, so neither lets a form go nor takes the tab.
