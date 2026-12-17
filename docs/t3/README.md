# T3 Code, feature by feature

The owner asked on 2026-12-08 for a scan of the latest T3 Code against ApplyCalm's code. These seven files are that scan. Each lists every feature of one area of T3 Code that a person sees or uses, with what ApplyCalm's code has today and the decision the feature carries.

T3 Code was read at commit 32cc2a8b of 2026-12-08, from its source and its 60 pages of user docs. ApplyCalm was read at commit 10784683. [T3_FEATURES.md](../T3_FEATURES.md) stays the place where the owner's decisions are written, by headline feature. A row here takes its phase from the section of that file that covers it.

## The files

| File                                                 | Area                                                                        | Rows | Built | Differs | Partly | Missing |
| :--------------------------------------------------- | :-------------------------------------------------------------------------- | ---: | ----: | ------: | -----: | ------: |
| [timeline.md](./timeline.md)                         | The thread's timeline and how messages are drawn                            |  226 |     4 |      28 |      6 |     188 |
| [composer.md](./composer.md)                         | The message box and everything in it                                        |  217 |    10 |      22 |      1 |     184 |
| [thread-actions.md](./thread-actions.md)             | What a person can do with a thread and its agent                            |  157 |     7 |      18 |      2 |     130 |
| [sidebar-navigation.md](./sidebar-navigation.md)     | The frame, the sidebar, navigation, shortcuts and the window                |  428 |    19 |      38 |     15 |     356 |
| [browser-panels.md](./browser-panels.md)             | The built-in browser and the side panels                                    |  201 |    13 |      16 |     10 |     162 |
| [settings-providers.md](./settings-providers.md)     | Settings, appearance and providers                                          |  400 |    10 |      31 |     17 |     342 |
| [agents-server-remote.md](./agents-server-remote.md) | The agent's tools, helpers, scheduling, and reaching the app from elsewhere |  328 |     1 |      19 |     10 |     298 |
| All seven                                            |                                                                             | 1957 |    64 |     172 |     61 |    1660 |

A feature that shows on two screens has a row in two files, so the sum is larger than the number of features. Find in thread, attachments, the queue and the question panel are counted this way.

## How to read a row

- "T3 Code feature" says what the person sees or does: the control, where it sits, its key and its states.
- "T3 source" names the file in T3 Code's checkout to open before building the feature (AGENTS.md, rule 29).
- "ApplyCalm today" is `built`, `built, differs`, `partly` or `missing`, with what a person would notice.
- "Evidence" names the code that shows it, or the search that found nothing.
- "Decision" is one of the values below.

| Decision        | Meaning                                                                                             | Rows | Not built as T3 Code has it |
| :-------------- | :-------------------------------------------------------------------------------------------------- | ---: | --------------------------: |
| `P0 (§N)`       | Section N of the map gave it Phase 0                                                                |    7 |                           5 |
| `P1 (§N)`       | Section N of the map gave it Phase 1, the phase in hand                                             |  195 |                         171 |
| `P2 (§N)`       | Phase 2                                                                                             |  278 |                         273 |
| `P3 (§N)`       | Phase 3                                                                                             |  297 |                         297 |
| `P4 (§N)`       | Phase 4                                                                                             |  125 |                         125 |
| `P5 (§N)`       | Phase 5                                                                                             |   89 |                          89 |
| `No (§N)`       | Section N says ApplyCalm does not build it, for the reason the cell gives                           |  118 |                             |
| `No: code only` | It makes sense only for writing code. Each file also keeps a list of such features under its tables |    6 |                             |
| `Ask`           | No section covers it, and the owner decides first, because building it touches what the cell names  |  211 |                         211 |
| `Build`         | No section covers it. Rule 29 applies, and the owner has not given it a phase                       |  631 |                         598 |

## What the scan found

The map of 2026-11-30 listed headline features, and 842 of these rows had no section of it to stand on. Of the 195 rows in Phase 1, 171 are missing or differ from T3 Code, and 96 of those are work owed. The part "Phase 1, sorted" below gives the rest their reasons.

The gaps a person meets first follow, by area.

### The timeline

A reply shows as plain text once it is whole: no Markdown, no word-by-word writing, no "Thinking" line. No find in thread, no turn rail, no copy button or time under a message, no attachments shown in a message. A step is one fixed sentence that does not open to show what the tool took and gave. A run the person watched stays open after it ends.

### The message box

No attachments, no drafts kept for each application, a 4,000 character limit with no word to the person, no steering of a running turn, no controls on a queued message, no `/` commands, `@` mentions or skills, no recall of earlier messages, no dictation. Stop shows the whole time the agent works, and T3 Code shows it only while the box is empty. A question is a card with one text field, and T3 Code joins a panel to the box with choices, number keys and steps.

### Thread actions

No menu on the title, no rename, no delete of an application, no undo. No "Edit from here", no fork, no side chat. A run at work when the app quits ends as failed, and nothing resumes it. A usage limit shows as "Codex stopped before it finished". Helper agents run and the feed shows nothing of them.

### The frame

No command palette, about 90 keyboard shortcuts missing, no right-click menu, no toasts, no desktop notifications. The sidebar holds links and "Working on", and T3 Code's sidebar is the list of threads with search, pins and sections. The window forgets its size and place, and the menu has no Settings item.

### The browser

No More menu, so no per-tab appearance, no find on page, no zoom, no hard reload, no clearing of cookies. The New tab button is off. The address field refuses typed words without a message. No Stop while a page loads, no loading bar, no right-click menu in a page, no screenshot or annotation tools. A failed page says only "This page did not open".

### Settings

One long page, where T3 Code has sections, a search field and a key to open it. No themes beyond light and dark, no font or text size, no notification settings, no keybindings page, no usage page, no update button, no licences page. Only Codex has sign-in, a model and a path.

### The agent and the server

No scheduled tasks beyond the daily posting watch, no usage tracking, no speech, no MCP servers or skills the person adds, no phone app and no remote access. Most of these carry a later phase in the map.

## Phase 1, sorted

On 2026-12-17 the owner moved three sign-in items and three playback items to Phase 2. That leaves **90 of the original 96 items** in Phase 1, including 12 of the 15 provider items and 25 of the 28 attachment items. The tables below preserve the original scan.

On 2026-12-17 all 90 rows from the list at `f3e9301f` that stayed in Phase 1 were marked built on main at `9142e4d4`. The macOS test build passed 607 tests in 64 files across the 11 areas below. The tests used local forms and scripted providers. Reading the screenshots caught one problem the tests missed. After opening search results, “Scroll to end” covered the next heading in both languages. The [Phase 1 exit test](../ROADMAP.md#phase-1-the-core-loop-for-the-author) still needs real applications and a comparison with the time it takes to apply by hand.

The Play button on a video draft and playback of sent audio and video wait for a provider that accepts recordings. See [Messages and composer](../T3_FEATURES.md#3-messages-and-composer).

Installed Codex handles the browser response itself. ApplyCalm keeps the controls to open the sign-in page and copy its link. The field for pasting a return address and the help for that step belong with managed sign-in. “Continue authentication” and its expiry message belong with providers that use the Agent Client Protocol. See [Settings and providers](./settings-providers.md#85-sign-in-and-sign-out).

A Phase 1 row that differs from T3 Code is not always work owed. Claude sorted the 171 rows by reading each against the map's own words. The owner can move any of them.

| Group                                  | Rows | What it means                                                                                                                                                                                                                   |
| :------------------------------------- | ---: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Owed                                   |   96 | The map says "Same", or names a part ApplyCalm lacks                                                                                                                                                                            |
| Met as the map words it                |   42 | The map gives ApplyCalm a form of its own, and the code has that form. A title made of the company and the role, with no model to write it, is one                                                                              |
| Built for Codex                        |   11 | The rest of the row comes with each other provider in Phase 2, or with the first-run page of Phase 3                                                                                                                            |
| The thread's look, for the owner       |   12 | The map says question cards, a fit card, a CV changes card and steps as plain sentences. T3 Code joins a question to the message box and draws a plan as one card. The owner said on 2026-12-08 that the thread follows T3 Code |
| Held by the guard or a tool definition |   10 | T3 Code's agent goes to any address, clicks anything and attaches any file. ApplyCalm's guard refuses that. A change there is a task of its own that the owner reads (AGENTS.md, rule 28)                                       |

A row that is not owed names its group after the phase, as in `P1 (§2): met as the map words it`, `built for Codex`, `the owner decides the look` or `held by the guard`. A Phase 1 row with no group that is missing or differs is owed.

Three rows of the scan were wrong against T3 Code's source. One put the model picker at the start of the message box's foot. One said the effort column shows the levels of the model under the pointer, where it shows the picked model's. One called Fast a switch, where the speeds are parts of one choice. Few rows were read a second time, so each row is read against the source again before it is built.

The 96 owed rows make these pieces of work. "Next" is the item of PROGRESS.md that holds each.

| Piece of work                                                                                                                                                     | Rows | Next |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---: | ---: |
| Attachments: the button, paste and drop, the row above the text, the limits, and files shown in a sent message                                                    |   28 |  134 |
| Find in thread                                                                                                                                                    |   17 |  132 |
| Settings, Providers: the sign-in that opens when an account is added, a link to copy when the sign-in page did not open, cancelling an install, and smaller parts |   15 |  138 |
| The turn rail                                                                                                                                                     |   10 |  133 |
| The message box's buttons: Stop only while the box is empty, "Stopping…", a spinner while a message goes, and the reason Send is off                              |    5 |  138 |
| A step that opens to show what the tool gave                                                                                                                      |    4 |  135 |
| The feed's small parts: a smooth move to the end, the title on one line, the line for a change of agent                                                           |    4 |  135 |
| The New application button and the shortcuts for it, for the picker and for the effort                                                                            |    4 |  138 |
| The tab's appearance                                                                                                                                              |    3 |  137 |
| The picker: the provider's icon, the effort in a column, the speeds in the foot                                                                                   |    3 |  138 |
| The CV's PDF: the application's saved PDF shown in the app, zoom and find                                                                                         |    3 |  138 |

Attachments wait for the owner's choice of which turns receive a file. Seven rows of the question panel left Phase 1 for `Ask` in this sorting, because choices, number keys, several questions in one call and a question left unanswered each need a change to the `ac_ask_user` tool definition.

## Built since the scan

The counts in this file are the scan's, at commit 10784683. They are not moved as rows are built, and each row says in its own file what ApplyCalm has now. A line number in a row's evidence is the scan's too, and a row changed since names the part of the file.

Find in activity now covers the 17 Phase 1 rows in [the timeline](./timeline.md#17-find-in-thread), [thread actions](./thread-actions.md) and [sidebar navigation](./sidebar-navigation.md). Open it from an active job’s menu, the command palette or the keyboard. Find expands a long message or a folded question when it hides a match. Opening Find from a search across applications and searching in Zen mode wait for Phase 2.

Attachments (Next 134) are built on `t3-attach-deliver` and `t3-attach-box`, for pictures: a GIF, a JPEG, a PNG or a WebP. Of their rows in `composer.md` §1, §6 and §8 and in `timeline.md` §5, one is built, seven are built with a difference and the row of thumbnails was partly built. Next 152 adds preview and overflow buttons to the draft on `composer-picture-preview`. A preview of a sent picture is in Phase 2. The other rows left out give their reasons: HEIC photos, video, files that are no picture, folders, chips in the text, a window's snapshot, and the rows about an upload, which ApplyCalm does not have.

The thread's smaller parts (Next 135) are built on `t3-thread-parts`, for the eight Phase 1 rows `timeline.md` owed there. All eight have an ApplyCalm version. "Scroll to end" goes there in a smooth move, the header's title keeps to one line, a step opens when its line cuts its detail, a run in progress keeps its spinner, and a change of agent is a divider in the feed's middle, which names what changed alone inside one account. The owner chose to keep the step details and job search links only (Next 157). The scan's example for a change of effort was corrected against `V2LifecycleRow.tsx`.

Five more rows of `timeline.md` (Next 135) are built on `t3-thread-look`, three of them with a difference. A run stands open while it works and folds when it ends. A run the person stopped reads "You stopped after" and stays open until a newer run starts. Messages sent one after another flatten the end corners between them, at the feed's own gap. A long message is cut with a fade over "Show full message", and find opens it to reach a match. The scan's row for the cut was corrected against `useTallEnoughToFold.ts`: T3 Code cuts a message only from 22rem.

The message box's buttons (Next 138) are built on `t3-composer-buttons`, for the five Phase 1 rows `composer.md` §2 owed. Four are built with a difference and the fifth keeps its own: the send button's name stays "Send", in the browser's own hover text, as every icon button of the app. Stop stands alone while the agent works and the box is empty, and the queue button takes its place once something is written. A pressed Stop is off and reads "Stopping…" in its hover text until its run ends, or for 10 seconds. A message with pictures on its way turns its button into a turning circle. An off button says why in its hover text, with ApplyCalm's own reasons. The half second in which T3 Code ignores a click after a stop lands is not built: its row is not among the five.

The agent picker (Next 138) is built on `t3-agent-picker`, for two of the three Phase 1 rows `composer.md` §16 and §17 owed. Its menu is as wide as the message box and stands over it. The picked model's reasoning levels show in a column beside the accounts and models, and a model with none says so. Standard and the speeds the model offers stand side by side in the foot, over the note that a pick applies from the next turn. The button shows Fast as a bolt. Up, Down and Enter reach every choice. The third row is on `picker-provider-icon` (Next 222, Question 70). The button shows the provider’s mark when the account name fits beside it.

Settings, Providers (Next 138) starts on `t3-providers-small`, with the 15 Phase 1 rows `settings-providers.md` owed sorted against T3 Code's source. Two are built: the header says how long ago the providers were checked, and the person's own Codex has a reset that asks first. Two were met already in ApplyCalm's own form and their rows now say how: a failed check, and a saved path. Four do not apply to a sign-in that Codex runs, or wait for a later phase, each with its reason in its row: the icon's colour badge, the field for a pasted address, "Continue authentication" and the help under the sign-in. Codex offers ChatGPT and API key sign-in on `settings-codex-sign-in` (Question 71). Six more were owed, each built on a branch of its own: the sign-in link to open or copy on `t3-sign-in-link`, "Change account" on `t3-change-account`, cancelling an install on `t3-install-stop`, "Reinstall needed" on `t3-reinstall`, and on `t3-add-account` the two rows of the dialog that adds an account, with its sign-in step.

The New application button and four shortcuts (Next 138) are built on `t3-new-application`, for the four Phase 1 rows of `sidebar-navigation.md` (38, 303, 340 and 350) and rows 80 and 81 of `composer.md`, each with a difference. The button stands at the end of the sidebar's "Working on" heading. Mod and N, or Mod, Shift and O, open the new application screen. Mod, Shift and M opens or closes the agent picker, and Mod, Shift and E opens it with the focus on the picked reasoning level. A held key does nothing, and a dialog, or a menu other than the picker, keeps the keys. The two effort commands without a default key are left out.

The CV's PDF (Next 138) is built on `t3-cv-pdf`, for rows 302, 303 and 304 of `browser-panels.md`, two of them with a difference. "Open the PDF" on an application's record shows the PDF it saved in a dialog, as ApplyCalm has no file panel yet, page by page, with T3 Code's steps, zoom and find. A CV ApplyCalm prints has no links between its pages, so none are built. Find reads a page as the CV import reads it, an Arabic line from the right, and misses a word drawn with a ligature, which PDF.js reads back to front.

Files dropped on an application's row in the sidebar (Next 138) are built on `t3-sidebar-drop`, for row 141 of `sidebar-navigation.md`, with a difference. While files are held over a row, the row shows a ring in the accent colour. The drop opens that application, and once its view is read, its message box takes the files as it takes a drop on itself. Dropping a folder opens a list of supported files on this computer. The person chooses which files to attach. An application whose site is not yet confirmed says so in its box.

Sidebar search (Question 117) is on `search-all-applications`. It uses the Applications page's search and lists active, settled and closed jobs together. The query stays when a person opens a match. Clear and Escape restore Working on. The remaining differences appear in [sidebar navigation §2](./sidebar-navigation.md#2-thread-search-in-the-sidebar).

The turn rail (Next 133) is built on `t3-rail`. All 10 of its rows in `timeline.md` §16 are built, and four of them differ: what a mark stands for, the strips in view at rest, the preview's words and how the step buttons show.

## The browser in dark mode

ApplyCalm gives Electron the app's appearance as its theme. One probe on the test build read `prefers-color-scheme: dark` as true inside the tab of a dark app. The made-up form it opened has no dark style, so the form stayed white. Not run in a dark app: a page with a dark style, the blank tab, a page's first paint and the page for an address that did not open. What ApplyCalm lacks is T3 Code's choice for one tab (System, Light, Dark in the browser's More menu) and its default in Settings. The owner asked for both on 2026-12-08, and section 7 of the map now gives them Phase 1. When the scan was written no end-to-end test opened the tab in a dark app.

The first such test, on 2026-12-08, found what the probe missed. The probe read the page before the agent connected. While the agent's reader is connected, Playwright tells each page, each frame from another site and each tab a page opened that the scheme is light, so a dark app's tab turned light for as long as the agent read it. T3 Code names the same thing in `apps/server/src/preview/ServerBrowser.ts` and undoes it on the page after it connects, which the test showed as a flash of light. ApplyCalm's relay sends that one feature on empty, so no page hears it. The same test read the base under a page with no background as opaque white, with no code needed, so the row that called it missing is corrected in [browser-panels.md](./browser-panels.md).

## The review of 2026-12-13

The owner asked on 2026-12-13 what ApplyCalm misses next to T3 Code, above all in working with agents, and why its screens feel rough, Settings most. Gemini and GPT each read ApplyCalm at commit 99d1c04e, and Claude checked every claim against the code. [review-2026-12-13.md](./review-2026-12-13.md) keeps the 34 findings that held in whole or in part, Settings next to T3 Code's, and the order to build them in.
