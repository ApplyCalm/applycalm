# Progress

## Now

The code audit of 2027-01-01 is closed. A council of three read its 1,318 findings. The bugs went in with #752 to #755, and the repeated code, small cuts and weak tests with #756 to #761. What the work found beside them is Next 1419 to 1450. The owner then had the thread "ApplyCalm: everything in one place" settled, and the work below goes on in one new thread ([AGENTS.md](./AGENTS.md)). One pull request is open at a time, in this order:

1. The end-to-end tests are done (#762, #763), and so is what they led to: the words of a longer Arabic CV for a screen reader on the phone (#764), and a CV whose language was saved by its name (#765).
2. Applications from another computer (T3_FEATURES row 135) are built, with the way through ApplyCalm's own server as the last part (#766). Nobody has tried that part with the real server or between two real networks.
3. The open boxes of the roadmap that need nothing from the owner. On `main` since #768: dates and kept-out lines in My profile, answers and forms through a quit and a crash, a quit on a busy Mac, closed parts of a form and one press for one application (#772). In work: boxes that a page draws itself (`fix/drawn-boxes`, Next 1203 and 1204), a start on a damaged workspace (`fix/damaged-start`, Next 450 and 1445) and a waiting line whose account is signed out (`fix/line-signed-out`, Next 1301). Then Next 554 with 551, 787 and 879, and the first part of 1193.
4. The first trials on a real Windows PC (`fix/windows-trial`) and on a real Linux desktop (`fix/linux-trial`, which stands on the first), as the owner asked on 2027-01-01.

Pi with the person's own setup is on `main` since 2027-01-01 (#748), so all seven AI tools have their switch there.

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

- 2027-01-02 On Linux, opening an AI tool's page asks for the key store's password only when a locked value of that tool is saved, and the privacy page says what the entry in the key store is called.
- 2027-01-02 On Linux ApplyCalm shows its window at the first start on Wayland, opens dark on a dark desktop, lets the phone see a form once the window is closed, and ends by itself in a shutdown. Settings says where closing the window quits, and the .deb brings the program that asks for the tray.
- 2027-01-02 The waiting line starts nothing on an account it knows as signed out, also when the person pressed Start now at a usage limit before. A sign-in to Codex counts only for an account of the kind they chose. Setups with keys of their own are accounts of their own, and a check from before a sign-out undoes nothing.
- 2027-01-02 The waiting line goes by one answer for each sign-in, the newest, and looks again by itself when it changes. A run that worked ends the wait for every setup on that sign-in, and a refused Codex key frees nothing. The button says Sign in to the tool by name, and Pi and OpenCode ask for their API key.
- 2027-01-02 The waiting line starts nothing on an AI account that nobody is signed in to. It says whose account it is, with a button to its page in Settings, and goes on by itself after a sign-in. A sign-in counts once the tool answers for the account (Next 1301).
- 2027-01-02 The end-to-end test of Codex's traits looks for the model's name on the agent button, as the app shows it (Next 1395).
- 2027-01-02 A workspace kept elsewhere behind a link is named after it moved aside, a restore that can still be undone leaves the notice, and a database that lost only the list of its migrations is not called damaged, as CodeRabbit asked.
- 2027-01-02 The two end-to-end tests of a start on another build's sign-ins look for the line that the log has since the Windows trial. They failed on main for a few hours.
- 2027-01-02 The note of a kept damaged workspace takes its place before the folder moves, so nothing can leave that folder unnamed. A start also stops where the database is lost beside held notes or downloads that came whole. The boxes call only an unreadable file damaged, and Your data shows the folder's path.
- 2027-01-02 An empty start is offered only where the workspace's file itself can't be read or is gone. Your data still shows the folder of the damaged workspace after Dismiss, a restore ends the notice, and the boxes name each step and warn against posting the files. A database that is gone while its CVs are there stops the start, where a new one would have removed them.
- 2027-01-02 A search finds "API" beside Arabic or any other letter outside Latin-1 on a computer set to Turkish or Azerbaijani too. The agent's two searches, the search of the applications and the names of their folders now make lower case in one way everywhere (Next 1445).
- 2027-01-02 A person whose workspace is damaged and who has no copy can start with an empty one. The damaged one moves whole to a folder with the date in its name, and a notice in the app says where it is until they dismiss it (Next 450).
- 2027-01-02 A CV's Word copy is opened first and then checked to be the file of that name and no link, as CodeQL asked.
- 2027-01-02 The test of an app that starts without PowerShell passes on Linux, where Bun opens no script with a backslash in its name.
- 2027-01-02 A test build on Windows refuses the folder of the installed app, whose sign-ins it would delete, and the tests' own clean-up goes through no linked folder there, as the council asked.
- 2027-01-02 The check that a test removes its temporary folder knows the app's own removal, which goes through no linked folder on Windows.
- 2027-01-02 The linter refuses `rmSync` in the code the app ships, as it empties the folder a Windows junction leads to.
- 2027-01-02 The privacy page names the copy of the installer that Windows keeps, and Next lists what the trial on a Windows PC left open.
- 2027-01-02 The test build and the end-to-end tests run on Windows. The made-up AI tools are programs there, no test looks into the person's own folders or runs a vendor's install script, and a hidden run takes no key press.
- 2027-01-02 The runners of the unit and the end-to-end tests work on Windows, and what the tests leave in the temporary folder goes there too.
- 2027-01-02 On Windows the phone sees the form with the window closed, a browser profile goes without an error notice, the error log goes on past 1 MB, `applycalm-cli start` ends at once, and no clean-up empties a folder the person had linked.
- 2027-01-02 The draft of one form opens no way out for another form of the page that is whole, as CodeRabbit found. A form whose page saves it for the first time beside a whole one waits for Send it once (Next 1469).
- 2027-01-02 One press sends one application. A script's copy of a held form goes no more beside it, whether it is JSON, has another order or lacks the pressed button, and the person's own Submit ends such a copy too (Next 419).
- 2027-01-02 A form that marks nothing as required waits for Send it once every field the person sees has an answer. A look-up of the one answer just typed still goes (Next 414).
- 2027-01-02 A tab of the person's with something typed in it stays while they are at its application, in any page of the app (Next 1138).
- 2027-01-02 The agent opens a closed part of a form by the button that is its heading, one part at a time, in place of giving the tab to the person before it filled anything. What a page sends as a part opens waits for the person, as after Next. A toggle, a part that shows "Bank details" and "Give consent" stay the person's (Next 460).
- 2027-01-02 A click on a button that opens a list, as Workday's "Country", tells the agent to use select, and the tab stays with it. Before, the tab went to the person. The read still shows such a button as any other (Next 461).
- 2027-01-02 On a busy Mac a quit could take 25 seconds and more, as Chromium waits for small files of its own. The app saves the cookies and the page storage of every browser profile before it quits now, and ends twelve seconds after its quit at the latest when that save is done (Next 117 and 567).
- 2027-01-02 A note of the person's press that the database refuses at a start, as on a full disk, stays in its file and is tried again, as CodeRabbit asked. No CV goes back to an application whose form may have been sent, also when the note of the press was lost.
- 2027-01-02 After a crash or a power cut, a form that waited for Send it says "Not sent" in place of asking for a form that is gone, and a CV can go back. The application's row offers "Open form". A form that may have been sent is left as it is (Next 1431).
