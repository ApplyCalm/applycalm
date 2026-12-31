# Progress

## Now

- Each AI tool with the person's own setup, by a switch of its own under Settings, Advanced. Codex, Claude Code, OpenCode, Antigravity, Grok Build and Kiro have one. Pi follows.
The owner has one thread for all of ApplyCalm since 2026-12-31 ([AGENTS.md](./AGENTS.md)). One pull request is open at a time, in this order:

1. The updates of four packages, on `chore/updates-2027-01`. They replace Dependabot's #568, #569, #570 and #572, whose lock files would bring back `ws` 8.23.2 and its two known flaws.
2. Grok Build with the person's own setup, on `feat/own-setup-grok`. The code of `packages/harness-bridge` is written. The switch in Settings, the docs, the reviews and a run against the real program are missing.
3. GitHub's checks. Two tests fail now and then on `main` (`use-counts.test.ts` and the speed tests of `elements-under.test.ts`). After them comes the owner's request of 2026-12-29: aim for checks that are four times as fast, with a pull request for each win.
4. The two reports of the audit that touch the app: a child tab missing from its opener's connection (R069-19) and frame notes kept until a tab closes (Next 1294). Then the audit is closed.
5. Pi with the person's own setup, then applications from another computer, then the open boxes of the roadmap that need nothing from the owner.

Waiting for the owner:

- The trial on their iPhone 16 Pro Max. They write "connected" when the phone is ready. A new CV from a file on the phone (Next 1160) is built after it.
- Ten real applications, the certificate for Windows, five testers, and the phone app on a real phone.

Built, and still to be tried: a Windows app that updates itself, and a shutdown, Windows and a Linux desktop with the window closed. The own setups of Codex, Claude Code, OpenCode, Antigravity and Kiro ran on stand-ins or a scripted model, and no real AI has asked through one yet. No released build has the address of ApplyCalm's own server.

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

- 2027-01-01 Grok Build can run with the person's own setup, by a switch under Settings, Advanced. It asks on the cards the other tools use before each command, change of a file and tool of the person's, whatever their own settings allow, and it goes on after a no. It reads files and searches the web without asking, and the warning says so. Its conversation goes with the run, its memory is off, and what the person allowed for good in Grok stays out. Tried with the real Grok 1.0.104 on a made-up setup and a scripted model, with no account and no AI.
- 2026-12-31 A locked turn of Grok Build sends xAI no counts, crash reports or copy of the session beside what the model needs, also for a person who had turned these off in Grok itself.
- 2027-01-01 The owner has one thread for everything, and Now lists the work in its order and what waits for the owner. The code audit stops after its two reports on the app itself.
- 2027-01-01 The lock file holds Bun's types at 1.5.0, as package.json names them.
- 2027-01-01 The type check reads Bun's types at 1.5.0.
- 2027-01-01 The app reads a CV in Word format with mammoth 1.13.1.
- 2027-01-01 The phone app draws its icons with react-native-svg 15.16.2. No phone build was made with it yet.
- 2027-01-01 Both apps use react-i18next 18.0.4, on a lock file that keeps ws at 8.23.4. Dependabot's own request would have brought ws 8.23.2 back, with its two known flaws.
- 2026-12-31 Six desktop test suites share one way to reopen an application. The tests keep its ID before leaving, wait for the list and then wait for the application’s feed (audit M003-07 and R038-05).
- 2026-12-31 Antigravity and Kiro can run with the person's own setup too, each by a switch under Settings, Advanced. Antigravity asks before each command, change of a file and tool of the person's, in a settings folder of the run's own that leaves their hooks, plugins and permission rules out. Kiro runs with all of their settings but its memory, and asks where neither it nor their rules already allow the step. Both ask on the cards that Codex, Claude Code and OpenCode use. A list of edits in one call shows its lines too, and Kiro's own questions come on a card, where no answer is never a yes. Tried against stand-ins that ask in the shapes of Antigravity 1.6.7 and Kiro 2.37.1. No real AI has asked yet.
- 2026-12-31 Three desktop form tests now share the hidden tab and reader setup. Each run counts its own stopped submissions and closes the reader before destroying the window (audit R040-26).
- 2026-12-31 Coming back to Settings' Providers from another section asks Pi again too, and a second return to the window while Check again runs no longer brings its older answer back. CodeRabbit found both on the pull request.
- 2026-12-31 Settings' Providers says “Ready” for every AI the person is signed in to, and no longer for Codex alone, as the owner asked. Claude Code, Antigravity, Grok Build and Kiro say “Signed out” when nobody is. Pi and OpenCode say “Not set up” while they have no key for a model ApplyCalm can run. The list, the head of the page and its Status row follow one rule. “Installed” stays where ApplyCalm could not find out, and the page says so.
- 2026-12-31 A card for a file that OpenCode wants to change reads that file through one open handle. Another file that takes its place in between, or a pipe, can't be read by mistake or keep the app waiting. CodeQL found it on the pull request.
- 2026-12-31 The release check stops for a tag when the secrets for macOS are missing, and a trial without a tag has a folder of its own, so no unsigned Mac app gets into a release. A signed Mac build takes 5 minutes in place of 22. Apple notarized the result, both apps opened, and one with a changed language file fails macOS's check (Next 1388 and 1389).
- 2026-12-31 OpenCode can run with the person's own setup too, by a switch under Settings, Advanced. What its own permission rules ask about waits on the same cards as with Codex and Claude Code, and after a no the agent hears why and goes on. OpenCode without such a rule asks nothing, and the warning says so. Tried with OpenCode 2.7.0 and a scripted model. No real AI has asked yet.
- 2026-12-31 The CV edit, removal and template tests share four scripted turns. Each still checks the Arabic DOCX text and verifies that later changes leave the application’s PDF intact (audit M004-13).
- 2026-12-31 The first signed Mac app exists. Apple notarized it, and macOS's own check accepts the app in its four files with the mark of a download. In a trial with a local server in place of GitHub, a signed build that was not notarized updated itself, kept a test cookie and refused a version with no signer. The iPhone app is signed for a real phone and has not been on one. Nothing is released.
- 2026-12-31 The desktop build tests now remove a cache input, a partial Mac app and six Git folders even when setup fails. All 45 cases passed before and after the change (audit R026-04, R026-06 and R026-07).
- 2026-12-31 Shared the clock helpers across the core tests. The same 86 cases passed before and after the change. Two overlapping calls kept different times, including after the tests reopened each database.
- 2026-12-31 Shared the database helper, unread job and reply readers across the tool tests. All 64 cases passed before and after the change. The stop test still removes its folder as soon as the server stops.
- 2026-12-31 Three provider suites used to leave 93 files when run together on Bun. Each made-up computer now has a separate folder that its test removes. The sign-in and tool tests use the same cleanup helper (audit R047-26, Next 1383).
- 2026-12-31 ApplyCalm’s own optional server runs. A real Android phone got a notification through it with its app closed, opened that application with a tap and answered, with its direct way to the computer cut. The iPhone simulator did the same through Apple, and its lock screen followed the computer. Cloudflare stands in front of the server and can read what the server can, so the privacy page and the phone app now say so. No released build has the server’s address yet.
- 2026-12-31 The desktop tests share one example of a ready Codex. The Settings tests can change a provider’s answer without creating the main tests’ temporary folders (audit M001-02).
- 2026-12-31 Nine desktop test files now load English and Arabic through the same function. A language change in one file leaves the others alone (audit M001-01).
- 2026-12-31 The phone tries every address once more with its full time after ApplyCalm's server, and never drops the key its computer waits with, as the council's second round asked (#724). Settings says so when that server is full. A test helper took a limit of the server's connection for the wait before the next call, which failed on GitHub alone, and a wait without an end held up its `red-check`.
- 2026-12-31 Settings says that an Off of Away from home was not saved also while Phone access is off, and drops the trouble of a phone that was removed. On Android the phone also gets through a network’s proxy to our server.
- 2026-12-31 Three reviews of the phone’s way through our server found gaps, and they are closed. The phone tries every address again after the server, an Off counts also where its safe refuses to forget the key, and an app too old for the server still connects at home and says to update it. Settings no longer says that no phone can connect while the server way works.
- 2026-12-31 A phone on another network can connect through ApplyCalm’s own optional server, without Tailscale. The switch Away from home in Settings, Phones turns it on, and a build without the server’s address has no such switch. The phone tries the computer’s own addresses first. It finds the computer at home again when the server fails or the switch is off, also after the computer was on another network.
- 2026-12-31 A check refuses a clock that a test file holds for all its tests, as one process runs many files and the clock then stands still for all of them. That broke GitHub’s runs twice.
