# Progress

## Now

The code audit of 2027-01-01 is closed. A council of three read its 1,318 findings. The bugs went in with #752 to #755, and the repeated code, small cuts and weak tests with #756 to #761. What the work found beside them is Next 1419 to 1450. The owner then had the thread "ApplyCalm: everything in one place" settled, and the work below goes on in one new thread ([AGENTS.md](./AGENTS.md)). One pull request is open at a time, in this order:

1. The end-to-end tests are done (#762, #763), and so is what they led to: the words of a longer Arabic CV for a screen reader on the phone (#764), and a CV whose language was saved by its name (#765).
2. Applications from another computer (T3_FEATURES row 135) are built, with the way through ApplyCalm's own server as the last part (#766). The phone was tried through the real server on 2027-01-02. Nobody has tried another computer that way.
3. The open boxes of the roadmap that need nothing from the owner. On `main` since #779: dates and kept-out lines in My profile, answers and forms through a quit and a crash, a quit on a busy Mac, closed parts of a form, one press for one application (#772), a start on a damaged workspace (#774), a waiting line whose account is signed out (#775), boxes that a page draws itself and the question above a group of choices (#777), and a stuck turn, menu shortcuts and a held form at ten tabs (#779). In work: a day in a calendar whose month changes by arrows alone (#778, Next 1193), and ordinary words that the guard takes for private ones (`fix/ordinary-words`, Next 551, 554, 787 and 879).
4. The first trials on a real Windows PC (#773), on a real Linux desktop (#776) and on a real iPhone (2027-01-02, with what it found in `fix/iphone-trial`). On the iPhone a whole application ran to Submit on the same network, over mobile data through ApplyCalm's own server and over Tailscale.
5. What the owner asked for on 2027-01-02: a guide in the app to connect from outside with Tailscale (`feat/tailscale-guide`), a new CV from a file on the phone (`feat/phone-new-cv`, Next 1160), and the Microsoft Store as a way to Windows that costs nothing. A council of three read the last one. Two said to build it with changes, one said not yet, and a trial on the Windows PC comes before any code.

Pi with the person's own setup is on `main` since 2027-01-01 (#748), so all seven AI tools have their switch there.

Waiting for the owner:

- Ten real applications and five testers.
- An account for the Microsoft Store, only once the trial on the Windows PC shows that the way holds. It takes the place of a certificate for Windows, as the owner spends no money on one.

Built, and still to be tried: a shutdown, Windows and a Linux desktop with the window closed, "Replace your file" on a real phone, and the phone app from a shop. The own setups of Codex, Claude Code, OpenCode, Antigravity, Grok Build, Kiro and Pi ran on stand-ins or a scripted model, and no real AI has asked through one yet. No released build has the address of ApplyCalm's own server.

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

- 2027-01-02 A part of a calendar that shows nothing is no arrow, also where it has a name for a screen reader. A press goes only to a part that still stands in its calendar, and the lists beside a day have to show the words they showed. A date in numbers beside the name of another month is a wrong day (Next 1193, the last points on #778).
- 2027-01-02 A page that asks for something slow as the agent turns or picks in a calendar can no longer send the form without the person once the answer is in. This holds for calendars with lists too, where it was so before. The second press is on what the calendar proves then, a listed calendar gets its click only in the month of the day, and a part with a name of more than 200 letters leaves the calendar to the person. A box that names another month is a wrong day wherever the word stands (Next 1193, after the last reading of #778).
- 2027-01-02 No button or link that stood on the page before a calendar opened is its arrow, and the guard judges the box again before each press. The press and the last look at the calendar are one call in the page, the weeks have to go on from the month before, and what the page sends waits until the day is read back. A date box that shows a weekday and a month, as "Sat, Mar 6, 2027", reads as its day again, and the agent hears which month a calendar got to when the time ran out (Next 1193, after the council's second round).
- 2027-01-02 A part of a calendar is its arrow only when every word on, in and around it is known, and only the calendar's own stand there. The agent presses it only after it read the calendar anew, and nothing once the page sent something or where a socket is open. A month that 120 presses can't reach gets none, the days have to be the new month's, and a box that names another month in any known language holds a wrong day (Next 1193, after the council).
- 2027-01-02 The agent picks a day also in a calendar whose month changes by arrows alone, as flatpickr before 4.6, bootstrap-datepicker, jQuery UI, react-datepicker, air-datepicker and Hijri ones draw it. It presses an arrow only where the page's own words or marks prove it, reads the month after each press and stops once that comes no nearer. Month names are read in every language the guard knows (the first part of Next 1193).
- 2027-01-02 In a text box the page builds, all that stands in it is the person's where they can write in any part of it or could before, also over a new connection to the tab. So a page that locks a line they wrote and adds an empty one no longer shows what stands in the locked one. In a box nobody could ever write in, the captions of tick boxes and words such as "Select..." stay in the read. A form in such a box hides no text from that check any more, whatever its fields are named.
- 2027-01-02 A text box the page builds stays the person's once its page locks it, also where they wrote inside the caption of a tick box or words such as "Mark". The app remembers which of these boxes a person could write in. A box that draws its text inside a button, and a form with a field named as a part of the browser, no longer get past that read.
- 2027-01-02 Fixed on #780 what CodeRabbit found in the last two commits: text in a shadow root, in a slot and under a part with no box of its own counts as the person's, one hidden choice no longer tells the answer, and "Date (of issue)" is an ID's also in brackets.
- 2027-01-02 What a person types inside the caption of a tick box, or in an editable part of a box that is not editable itself, stays hidden from the AI, and such a box with a chosen option in it keeps its mark when its page renames it. An automatic security review found the three gaps in the commit before.
- 2027-01-02 Two kinds of words the page itself draws in a text box of its own stay in the read, as before: the caption of a tick box in it, and words that only say to choose, as "Select...". Where a person can write in the box, both stay hidden. The guard's release suite found both.
- 2027-01-02 Under an ID's heading "Enter the number" and "Write the date here" stay the person's, as "Number" and "Date" do, in every language of the word lists. "Enter the number of years" and "Enter your phone number" there stay the agent's.
- 2027-01-02 The agent chooses an ordinary option such as "Ваше мiсто", written with a Latin "i", in a list a page draws and in a list with no name after a birth date. One that is odd for another reason, such as "ВIС", stays the person's (Next 879).
- 2027-01-02 The agent fills "Expected monthly salary in NIS (numbers only)". The words in brackets made the guard take NIS for an identity number (Next 551).
- 2027-01-02 A text box that a page builds itself stays the person's when the page renames it while it holds text, also with no name of its own, and a read shows it as [hidden], so the agent no longer types over what they wrote there (Next 554).
- 2027-01-02 The test of a program that writes more than a busy app reads uses long lines, so it takes a fifth of the time and keeps its own limit on a busy computer (Next 786).
- 2027-01-02 On Windows, Ctrl+Q in a page counts as a use of that page, as the menu has no such key there and the page alone gets it. One rule says so for the press and for the page now (Next 480, council on `small-waits`).
- 2027-01-02 A turn keeps 8 MB of its AI tool's output at most while the app is busy, and past that the tool waits, as it did before this branch. A program that writes without a pause could fill the app's memory until then. A broken pipe is told apart from a tool that closed again (Next 786, council on `small-waits`).
- 2027-01-02 A zoom key counts as the menu's only where the menu of that system takes it. Ctrl+Q on Windows, and on Windows and Linux Ctrl with = alone or with a key of the number pad, count as a press in the page again, as the page alone gets them (Next 480, council on `small-waits`).
- 2027-01-02 With ten or eleven tabs open, the row under the browser's bar says that no more tabs fit and to close some. Before, it said that ten were open and that closing one made room, which was untrue beside an eleventh tab that held a form (Next 1052, council on `small-waits`).
- 2027-01-02 A turn also ends two seconds after its AI tool closed where a program the tool left behind writes without a pause, and what the tool wrote is read whole with the person's own setup and with its input unread too. A tool that doesn't start now says that the program didn't open (Next 786, council on `small-waits`).
- 2027-01-02 With ten tabs open, a form the page sends to a new window on an act of the agent's waits for the person's Send it in one tab more. Before, it was stopped and nothing kept it. Ten stays the limit for every other window and tab (Next 1052).
- 2027-01-02 Copy, select all, the zoom and the menu's other shortcuts that change nothing in a page count no more as a press there, so a form the page sends by itself after one stays with the person. Before, it could leave for five seconds. A paste, a cut, undo, redo and every other key count as they did (Next 480).
- 2027-01-02 A turn whose AI tool closed without a result ends two seconds later and says that the tool closed, also while a program the tool left behind holds its output. Before, it waited until the person pressed Stop (Next 786).
- 2027-01-02 No guess by a page's CSS classes tells any more whose words stand beside a box drawn in a shared block, as a note under the block could shift all of them by one. Without a question mark before the first box, the block stays the person's. Words in bold inside a sentence of a long text over tick boxes are no longer a question. A bold question between two texts still is, and so is any over radio buttons (CodeRabbit and the security review of #777).
- 2027-01-02 The test of the sidebar's signs expects a waiting row to name the sign-in, as the line does since nobody signed in lets it rest.
- 2027-01-02 A birth date counts over its months also past a question between them, as "Why do we ask?", and a question of more than eight words keeps a notice over it from taking its answers away.
- 2027-01-02 A tick of a box with no label presses its words also where a star or an error stands beside them. It pressed the block around them, which a page that listens on the words alone did not hear (Next 1204).
- 2027-01-02 The agent sees and ticks each of several boxes that a page draws in one block, a hidden box and then a part of its own with the words, as the Layui library does. The guard reads the whole block for each of them, so "Date of birth" anywhere in it keeps them the person's. Where the page does not show whose words are whose, none is shown (Next 1203, first half).
- 2027-01-02 Radio buttons, boxes and switches under a question such as "Date of birth" are the person's also where that question stands over them as plain words or on a button and no group has it as its name. The agent could tick them, and the read said which was on (Next 363, first part).
- 2027-01-02 Next says which points are done or stand in it twice, and the roadmap has the score of the last runs on the saved forms, 259 and 260 of 263.
