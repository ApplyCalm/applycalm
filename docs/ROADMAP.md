# Roadmap: ApplyCalm

The phases are ordered by what must be proven first. Each ends with a test that decides whether to continue. There are no dates: a phase is done when its exit test passes.

**Order of audiences:** the author, then developers, then everyone.

---

## Phase 0: Spikes

**Goal:** Prove the assumptions the design rests on, with throwaway code, before building features.

- [x] Take an accessibility snapshot of an embedded Electron tab and act on it (Playwright over a relay, or plain CDP). Done on 2026-11-30 on macOS with Playwright, through a relay in the main process that opens no port, in a `WebContentsView` tab: 20 rounds out of 20, with a cross-site iframe and a file upload. Written answer in [spikes/electron-snapshot](../spikes/electron-snapshot/README.md). Still open: Windows and Linux, and the council's findings for Phase 1 in that README.
- [ ] Sign in to an employer site that uses Google or another single sign-on inside the embedded browser. Waits for the owner, who has to sign in with a real account.
- [x] Drive OpenCode, the first harness before the owner dropped it on 2026-11-30, through ACP from an Effect service: start a session, give it ApplyCalm's MCP server, pause and cancel. Done on 2026-11-30 under Bun and Node, not yet inside Electron. ACP has no pause, so a held tool call is the pause. Written answer in [spikes/effect-harness](../spikes/effect-harness/README.md).
- [x] Run the lockdown probe on OpenCode ([ARCHITECTURE §3.3](./ARCHITECTURE.md)): built-in tools off, ApplyCalm's prompt, and the user's global configuration, skills and plugins kept out. Done on 2026-11-30 with OpenCode 2.4.3: it passes. Written answer in [spikes/opencode-lockdown](../spikes/opencode-lockdown/README.md). OpenCode's free models refused a session with every built-in tool switched off.
- [x] Send the Claude Code questions to Anthropic. Dropped by the owner on 2026-12-22 ([ARCHITECTURE §3.5](./ARCHITECTURE.md)).
- [ ] Record the request that submits a real Greenhouse application, and hold and release it. Waits for the owner, who has to send a real application.
- [x] Drive Codex from the Effect service: start a session, call ApplyCalm's MCP tool, and cancel. Choose the MCP transport for Codex. Done on 2026-11-30 under Bun against a scripted model, not yet inside Electron. Codex runs through `codex app-server` with T3 Code's client, after `codex-acp` gave no setting per thread and cut a held call off at 300 seconds. The transport is loopback HTTP with a token per run. Written answer in [spikes/codex-lockdown](../spikes/codex-lockdown/README.md).
- [x] Run the lockdown probe on Codex ([ARCHITECTURE §3.3](./ARCHITECTURE.md)). Run against a scripted model on 2026-11-30: every built-in tool refused, with two gaps the owner accepted, three MCP resource tools and the user's global `~/.codex/AGENTS.md`. One round trip with a real model on 2026-12-01, from the owner's `~/.codex` on a ChatGPT plan: OpenAI's backend accepted ApplyCalm's prompt, `ac_ping` ran after ApplyCalm's approval, and the turn completed. Written answer in [spikes/codex-lockdown](../spikes/codex-lockdown/README.md).
- [ ] Have the first harness's cheapest model fill a real form from a snapshot. Waits for the owner, as it needs a real model on a real form.
- [ ] Reserve the name. Done on 2026-11-30: `applycalm.com`, the `ApplyCalm` organisation on GitHub and the public repository `ApplyCalm/applycalm`. Still to do: register `applycalm.app` and `applycalm.dev`, and reserve the `applycalm` name on npm.
- [x] Read the first harness's terms against the checklist in [ARCHITECTURE §3.5](./ARCHITECTURE.md). Done for Codex on 2026-12-01. OpenAI allows Codex's own sign-in through the app server for a local or open-source app, and recommends its Sign in with ChatGPT instead. The owner chose both, as T3 Code offers them.
- [x] Install, bundle and package a minimal Electron app with Bun, and note every step that still needs Node. Done on 2026-11-30 on macOS with Bun 1.4.5 and `electron-builder` 26.18.0: install, bundling, packaging an unsigned `.app` and running it all worked with no Node on the `PATH`. Written answer in [spikes/electron-package](../spikes/electron-package/README.md). Still open: signing, notarization, an installer file, Windows and Linux.
- [x] Run one storage test on Bun, and the same test inside Electron against `node:sqlite`. Choose the test runner that works inside Electron. Done on 2026-11-30 on macOS with Effect SQL and `@effect/sql-sqlite-node` 4.1.6: one `node:test` file passed all 6 tests on Electron 44's Node and in its main process. Under `bun test` the driver could not open a database, because it asks for extension loading and Bun's SQLite on macOS refuses it. The owner chose `node:test` for every test file, and storage tests on Electron's Node only. Written answer in [spikes/storage-sqlite](../spikes/storage-sqlite/README.md). Still open: Linux, Windows and coverage.
- [x] Drive the minimal app with Playwright in one end-to-end test. Done on 2026-12-01 on macOS with Electron 45.4.1 and `playwright-core` 1.65.1: a `node:test` file started the packaged app with a release's fuse settings, attached over its DevTools port as T3 Code's smoke test does, typed, sent and read the main process's answer, 10 times out of 10 under each of three runners, without the app ever coming to the front. Written answer in [spikes/electron-e2e](../spikes/electron-e2e/README.md). Still open: embedded tabs over this connection, Windows, Linux and CI.
- [x] Build one MCP tool with Effect's `McpServer` and call it from a harness. Done on 2026-11-30 with OpenCode 2.4.3, in the same spike.
- [x] Run one council review by hand on a spike, with three models from different vendors, and judge how much of it is useful. Done on 2026-11-30 on pull request 4, the Electron snapshot spike, with Claude Opus 5.5, GPT 6.2 Sol through Codex and Gemini 4 Neon through Antigravity. Of 18 findings once joined, 3 were faults in the spike, reproduced and fixed, 3 corrected its README, 8 are points for Phase 1 and 4 were dismissed. CodeRabbit had raised 1 of the 8. The owner chose to keep the council on every pull request that changes code from Phase 1, as [ENGINEERING §4.5](./ENGINEERING.md) says.

### Exit test

Each spike has a written answer. A "no" changes the design before Phase 1 starts.

The owner chose on 2026-12-01 to start Phase 1 step 1 while three items wait for the owner: the single sign-on, the Greenhouse request and the cheapest model on a real form. A "no" from one of them can still change the design.

---

## Phase 1: The core loop, for the author

**Goal:** Paste a Greenhouse job link, watch the form fill in the built-in browser, answer the questions it asks, and press Submit yourself.

Built in three steps, each usable on its own.

### Step 1: Fill and stop

- [x] Repository set up with Bun workspaces and one pinned Effect 4 version. Done on 2026-11-30: the formatter, the linter, the type check, the repository rules, the commit hooks and the security jobs ([CHECKS.md](./CHECKS.md)). The merge gates of [ENGINEERING §6](./ENGINEERING.md) that need app code, `tests-changed`, `red-check` and `coverage`, were built on 2026-12-22.
- [x] The design, before any screen is built: references, the design brief, one design on preview pages, the measured pass, and the owner's yes from screenshots ([DESIGN.md](./DESIGN.md)). Light, dark and follow-the-system are in from the first screen.
- [x] The checks that need app code, one at a time, each seen to fail on a planted violation: message files, tokens, entry points, the measured pass and a journey for every screen ([CHECKS.md](./CHECKS.md)).
- [x] A fake harness and a local server of made-up forms, so end-to-end tests need no AI and no live site.
- [ ] Council review on every pull request, run from the author's machine. Since 2026-12-21 the council reads only security-sensitive pull requests (AGENTS.md, rule 31), so the owner decides whether this item closes.
- [x] Electron shell with one built-in browser tab and a saved profile.
- [x] Languages from the first screen: message files for Arabic and English, direction set from the language, logical layout properties only, and lint rules against hardcoded text and left or right styles ([ARCHITECTURE §12](./ARCHITECTURE.md)).
- [x] Browser engine: snapshot, act, tab ownership with **Take control**.
- [x] Action guard, layers 1, 2 and 4, with the first recorded-form tests. Layer 5, the restricted-site list, was removed on 2026-12-08.
- [x] The Codex client and the Codex profile, locked down as in [ARCHITECTURE §3.3](./ARCHITECTURE.md), with the lockdown probe as a test.
- [x] ApplyCalm's MCP tool server with the profile, question, playbook, browser and handoff tools.
- [ ] Profile entered by hand in a simple form. The existing CV files are uploaded as they are, one or several. Still missing: uploading the person's own file. ApplyCalm keeps a CV's text and uploads a PDF it prints itself.
- [ ] Greenhouse playbook checked against live forms. Checked so far on local copies of ten public forms. A live form waits for the owner's own application.

### Step 2: Tailoring

- [x] Import of one or more CVs into the profile's entries, each kept as one of the user's CVs, confirmed by the user.
- [x] For each job the agent proposes the CV that matches it best, and the user confirms or picks another.
- [x] Tailoring patches with citations, and the before-and-after view with a switch per change.
- [x] One left-to-right and one right-to-left template, printed to PDF.
- [x] The application language follows the job posting, separately from the interface language.
- [x] Forms and CVs in any language, as [ARCHITECTURE §12.4](./ARCHITECTURE.md) says with its limits, tried on made-up forms in ten languages.

### Step 3: Routes and tracking

- [x] Find the employer's page from a company and role.
- [x] Site confirmation before personal data is typed (guard layer 6).
- [x] Applications list with statuses, and the archived job description.
- [x] Network hold (guard layer 3) for Greenhouse.
- [x] Saved answers screen.
- [x] Every T3 Code feature that [T3_FEATURES.md](./T3_FEATURES.md) marks **P1**, as the owner chose on 2026-12-01.

### Exit test

- 10 real applications sent through ApplyCalm.
- Zero agent submissions in real use and in the guard test suite.
- Every screen works and reads correctly in Arabic and in English.
- Every merged change passed the merge gates, and the guard's decision code has 100% line and function coverage.
- Active minutes per application measured against applying by hand. The app counts the minutes in it, which the record shows. The minutes by hand are still to be measured.

---

## Phase 2: Developer release

**Goal:** Other developers can install it, connect the harness they already use, and apply to jobs at tech companies.

- [x] Claude Code, Antigravity, Grok Build and Kiro run applications, pulled in by the owner on 2026-12-22. Grok Build and Kiro still need a run with a signed-in account ([ARCHITECTURE §3.2](./ARCHITECTURE.md)).
- [ ] Decide how harnesses published only as npm packages run for users without Node ([ARCHITECTURE §3.4](./ARCHITECTURE.md)). Waits for the owner's decision.
- [ ] The Advanced switch **Run this AI with my own setup**, with its warning and the **Own setup** label on threads. Built for Codex. Still missing: showing Codex's own approval requests to the person, which ApplyCalm refuses today, and a switch for the other providers.
- [ ] Harness detection, and **Install** and **Sign in** buttons that install the reviewed release and open the vendor's own sign-in. Settings' Providers, as T3 Code's, were pulled in on 2026-12-06 by owner decision: seven providers found as a CLI or with their desktop app, the vendor's install script, and Codex's browser sign-in, model and path. Sign in and Sign out for Claude Code, Antigravity, Grok Build and Kiro were built on 2026-12-22 on stand-ins, and wait for a try with real accounts. OpenAI's managed-token flow remains in Phase 2 ([ARCHITECTURE §3.4](./ARCHITECTURE.md)).
- [x] Hand a thread over to another harness or model mid-application ([ARCHITECTURE §3.7](./ARCHITECTURE.md)). The next turn runs on the agent the person picked. Tests cover two Codex accounts, and a change from Codex to Claude Code on stand-ins, whose turn gets the record, the answers and the messages.
- [ ] Helper agents: `ac_delegate` and `@model`, read-only. A helper runs on the application's own agent or on another provider and model, after the notice of who gets the data, and its row in the feed and the record name them. Built on 2026-12-23 on stand-ins. Still missing: a run with real accounts.
- [x] Thread basics from T3 Code: queue or steer a follow-up, pin, settle, snooze, archive, search, resume after restart (2026-12-23). No signed-in agent has taken a message while it worked yet.
- [ ] The posting watch: a posting that closes before the user applied marks the application **Posting closed** and settles its thread ([ARCHITECTURE §6.3](./ARCHITECTURE.md)). Each primary playbook records its `posting_closed` answers. Greenhouse's and Lever's come from postings that had closed. Ashby's comes from an address with no posting, until one that closed is seen.
- [x] Forms on any site, with no playbook: Next, Continue and Add another behind a hold on what the page sends, scored on employers' own forms (the owner, 2026-12-22).
- [ ] Lever and Ashby playbooks, tested, with network hold. The network hold works on both. Both playbooks are still drafts, checked on local copies of ten public forms each and on no live form.
- [x] **Save this job** in the toolbar.
- [x] Prepared pack for job-board-only applications, and email drafts.
- [ ] Packaged builds for macOS, Windows and Linux (unsigned, with instructions). The release job has built and started the app on all three systems, and the README has the instructions. Still missing: a release job that passes to its end, and a published release.
- [ ] Public repository, contributor guide for playbooks, security and privacy page, short demo video. Still missing: the demo video.
- [x] Contributor guide for code: the test-first rule, the merge gates and the rules for coding agents, in [CONTRIBUTING.md](../CONTRIBUTING.md).
- [ ] Council review in CI for outside pull requests, with API keys and the rules in [ENGINEERING §4.6](./ENGINEERING.md). Not started. It needs the owner's API keys.
- [ ] Every T3 Code feature that [T3_FEATURES.md](./T3_FEATURES.md) marks **P2**, as the owner chose on 2026-12-01. Still missing: Sign in with ChatGPT, preparing several applications one after another, queue or steer, a link to an application, related threads, force stop, files in answers, long pastes and locked PDFs, **Ask before each step**, pointing at a field, Claude's compaction settings and the command line tool.

### Exit test

- Developers outside the project complete real applications and report back.
- At least one playbook fix arrives from an outside contributor.

This is the point to decide whether to continue to Phase 3. Real use by developers is the signal. Silence means stop or rethink.

---

## Phase 3: Release for everyone

**Goal:** A non-technical person installs ApplyCalm, connects an AI and prepares an application without help.

- [x] On first run, offer **Use what you have**, **I have ChatGPT**, **I have Claude** and **Start free**. Built on 2026-12-22 with the CV import and the preferences after it.
- [ ] Under **Start free**, ask the person to choose OpenCode’s free models or Gemini through Google Antigravity. The set-up offers Gemini and says OpenCode's models are on hold. Retest OpenCode with built-in tools off and verify Antigravity’s free allowance through ACP. Check each provider against [ARCHITECTURE §§3.3 and 3.5](./ARCHITECTURE.md) before offering it.
- [ ] Signed and notarized macOS builds, signed Windows installer, auto-update. The release job can sign and notarize. Still missing: the certificates, which the owner buys, and auto-update.
- [ ] Fill-only mode polished for sites without a playbook, since these users meet many more systems. On twenty forms with no playbook it fills 257 of 263 questions ([ENGINEERING §2.4](./ENGINEERING.md)). Still missing: the other six, and a try on live forms.
- [ ] Workday playbook and other systems common outside tech, chosen from real job listings in several fields. The [desk research](./research/application-systems.md) of 2026-12-23 says which systems come first. Workday, iCIMS, Taleo and SuccessFactors have draft playbooks and made-up test forms. Still missing: a check on their real forms, which stand behind accounts, so it waits for the owner.
- [ ] Research where Arabic-speaking job seekers actually apply (regional job boards, employer sites, email), read each board's terms, and decide the route for each. Test how application systems read an Arabic CV. The [desk research](./research/arabic-job-boards.md) of 2026-12-23 proposes a route for each board, and the owner has not decided yet. Still missing: the test of an Arabic CV.
- [ ] Error messages and recovery written for people who cannot debug. The messages say what to do, with a button where the app can help. Still missing: recovery when a page or the window crashes.
- [ ] Every T3 Code feature that [T3_FEATURES.md](./T3_FEATURES.md) marks **P3**, as the owner chose on 2026-12-01. Built so far: project agents, model order and hiding, colours, text size and the fixed shortcuts. Still missing: forks and merging back, one task to two models, edit from here, side chats, usage limits and the usage page, a fallback model, context chips, citing a reply, prompt recall, dictation, the bug report card, more browser profiles, cookie import, recordings, the floating preview, WSL, the update button, the text model, background activity, traces, and a listen by a person who uses a screen reader.

### Exit test

Five non-technical people each install ApplyCalm, connect an AI and prepare one application with no help. Every point where one of them gets stuck is fixed and the test repeated.

---

## Phase 4: Phone companion

**Goal:** Review, answer, take control and submit from a phone.

- [ ] Decide the transport (see [ARCHITECTURE §8](./ARCHITECTURE.md)). Waits for the owner's decision.
- [ ] Pairing by QR code, with approval on the desktop and per-device revocation. Not on `main` yet.
- [ ] **Needs you** list on the phone. The computer sends the list to an allowed phone and takes its answers. Still missing: the phone app that shows it.
- [ ] Live tab view with touch, keyboard and **Take control**. Tests show what a tab does with a phone's taps, text and pictures. Still missing: the view itself and the phone app.
- [ ] Every T3 Code feature that [T3_FEATURES.md](./T3_FEATURES.md) marks **P4**, as the owner chose on 2026-12-01. Not started.

### Exit test

Prepare five applications on the desktop, walk away, and finish all five from a phone, including one verification step.

---

## Phase 5: Community and reach

- [ ] More community playbooks. Six drafts wait for a check on real forms. None has come from outside yet.
- [x] Scheduled tasks: a job scout for employers the user follows, using the public job feeds of Greenhouse, Lever and Ashby ([ARCHITECTURE §6.4](./ARCHITECTURE.md)), and follow-up reminders. Both run while the app is open. Running them with the app closed needs a background service, which is not built.
- [ ] Thread tools for agents (`ac_thread_list`, `ac_thread_read`, `ac_thread_launch`). Not started.
- [ ] An MCP endpoint for outside agents, under the same guard. Not started.
- [ ] An "Open in ApplyCalm" link that carries a job address. Built: a bookmark in Settings sends the address, and it waits in the box of a new application until the user presses Send. Still missing: a try with an installed, signed build on macOS, Windows and Linux.
- [ ] Optional status tracking from the user's inbox. Not started.
- [x] More CV templates. Compact and Modern stand beside Classic, and each CV keeps the one the user picks.
- [ ] Add profiles for more agents from the ACP registry. OpenCode, Antigravity and Kiro use ACP today. Still missing: other agents of the registry.
- [ ] Every T3 Code feature that [T3_FEATURES.md](./T3_FEATURES.md) marks **P5**, as the owner chose on 2026-12-01. Not started, apart from the parts that other phases built.

---

## Decisions made

| Decision                            | Choice                                                                                                                                                | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| :---------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Name**                            | ApplyCalm                                                                                                                                             | Chosen 2026-11-30. It says what the product is for: careful applications, the opposite of mass-apply. The first working name, "Landed", belongs to an existing hiring app. A second candidate, "Jobharness", was dropped because its `.com` is held by someone else and "harness" means nothing to a non-technical user                                                                                                                                                                |
| **Tool prefix**                     | `ac_`                                                                                                                                                 | The MCP server is named `applycalm`. Tools are named like `ac_browser_act`, as T3 Code's are named `t3_…`                                                                                                                                                                                                                                                                                                                                                                              |
| **Website**                         | `applycalm.com`                                                                                                                                       | Registered by the author on 2026-11-30. `applycalm.app` and `applycalm.dev` will point to the same site and are still to be registered                                                                                                                                                                                                                                                                                                                                                 |
| **Repository**                      | `ApplyCalm/applycalm`, public, under the organisation                                                                                                 | Changed on 2026-11-30. The first choice was the author's personal account. The organisation gives a link with the product's name, and maintainers can be added later without moving the repository. Public from the start, because GitHub's branch rules, code scanning and secret scanning are free for public repositories only                                                                                                                                                      |
| **How ApplyCalm reaches a harness** | Codex through its own app server, with T3 Code's client. Native RPC for Pi and ACP for other harnesses                                                | One small profile per harness. Codex chosen by the owner on 2026-11-30, after `codex-acp` gave no setting per thread and cut a held call off at 300 seconds ([spike](../spikes/codex-lockdown/README.md)). ApplyCalm's own agent loop, and Pi with an ACP extension, were considered and not chosen ([ARCHITECTURE §3.1](./ARCHITECTURE.md))                                                                                                                                           |
| **ACP library**                     | The official TypeScript SDK, under ApplyCalm's own Effect service                                                                                     | The SDK carries the messages only. Prompts, tools and lockdown are settings ApplyCalm sends                                                                                                                                                                                                                                                                                                                                                                                            |
| **MCP server library**              | Effect's `McpServer`, from `effect/ai`                                                                                                                | Chosen on 2026-11-30, after the [Effect spike](../spikes/effect-harness/README.md). The official MCP SDK was the alternative                                                                                                                                                                                                                                                                                                                                                           |
| **MCP transport**                   | Loopback HTTP with a random token per run                                                                                                             | Chosen by the owner on 2026-11-30, after the Codex spike, as T3 Code serves its own tools to Codex. It replaces MCP over the ACP connection ([ARCHITECTURE §3.6](./ARCHITECTURE.md))                                                                                                                                                                                                                                                                                                   |
| **Codex home**                      | The person's own `~/.codex`                                                                                                                           | Chosen by the owner on 2026-11-30, to reuse the person's sign-in. The user's global `~/.codex/AGENTS.md` reaches the model, and the owner accepted that gap. A Codex home of ApplyCalm's own closed it in the spike, at the cost of a second sign-in                                                                                                                                                                                                                                   |
| **Codex sign-in**                   | Both, as T3 Code offers them: the person's own `~/.codex` for someone who already uses Codex, and OpenAI's Sign in with ChatGPT for everyone else     | Chosen by the owner on 2026-12-01, after reading OpenAI's terms. OpenAI allows Codex's own sign-in through the app server for a local or open-source app, recommends Sign in with ChatGPT, and does not allow the first for a commercial or hosted service ([ARCHITECTURE §3.5](./ARCHITECTURE.md))                                                                                                                                                                                    |
| **Training notice**                 | Before the first run                                                                                                                                  | Chosen by the owner on 2026-12-01. A personal ChatGPT plan may train on what Codex sends unless the person turns that off, and a CV is personal data ([PRD](./PRD.md), principle 4)                                                                                                                                                                                                                                                                                                    |
| **Component set**                   | Base UI, as in T3 Code                                                                                                                                | Chosen by the owner on 2026-12-01. shadcn was the alternative                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Embedded view type**              | `WebContentsView`                                                                                                                                     | Chosen on 2026-11-30, after the [Electron snapshot spike](../spikes/electron-snapshot/README.md). A `<webview>` guest was the alternative. It was not tested, and Electron's documentation advises against it                                                                                                                                                                                                                                                                          |
| **Claude Code**                     | Run the person's own install, as T3 Code does                                                                                                         | On 2026-12-22 the owner removed the wait for Anthropic's answer ([ARCHITECTURE §3.5](./ARCHITECTURE.md))                                                                                                                                                                                                                                                                                                                                                                               |
| **Google**                          | Antigravity, not Gemini CLI                                                                                                                           | Gemini CLI stopped serving Google AI Pro, Ultra and free individual users on 18 June 2026                                                                                                                                                                                                                                                                                                                                                                                              |
| **User override of the lockdown**   | Full override, off by default                                                                                                                         | An Advanced switch per harness runs it with the user's own tools, skills and MCP servers. The action guard still applies. The lockdown guarantee does not, and the user is told ([ARCHITECTURE §3.3](./ARCHITECTURE.md))                                                                                                                                                                                                                                                               |
| **First harness**                   | Codex                                                                                                                                                 | Chosen by the owner on 2026-11-30, when the owner dropped OpenCode. Codex signs in with a ChatGPT plan or an API key. Its terms and its lockdown are checked in Phase 0                                                                                                                                                                                                                                                                                                                |
| **OpenCode**                        | Phase 1, direct API keys through ACP                                                                                                                  | The owner moved this to Phase 1 on 2026-12-17. Show eligible free models but hold free runs until OpenCode confirms the terms ([ARCHITECTURE §3.5](./ARCHITECTURE.md)).                                                                                                                                                                                                                                                                                                                |
| **Free start**                      | OpenCode or Google Antigravity in Phase 3                                                                                                             | On 2026-12-16 the owner chose to let the person pick either provider on first run ([Question 4](./log/owner-answers.md)). Antigravity offers Gemini through a personal Google Account with a weekly allowance.                                                                                                                                                                                                                                                                         |
| **Where the core runs**             | Inside Electron's main process, on Node                                                                                                               | Fewer moving parts for one developer. A separate core process on Bun was the alternative ([ENGINEERING §1.4](./ENGINEERING.md))                                                                                                                                                                                                                                                                                                                                                        |
| **Test runners**                    | `node:test` in every test file. `bun test` runs unit tests, and `electron --test` with `ELECTRON_RUN_AS_NODE=1` runs integration and end-to-end tests | Chosen on 2026-11-30, after the [storage spike](../spikes/storage-sqlite/README.md). One test API on both runtimes and no test-runner package. Effect's `TestClock` works without `@effect/vitest`. Storage tests run on Electron's Node only, because the SQLite driver cannot open a database under Bun on macOS. The owner chose Electron's Node for end-to-end tests on 2026-12-01, after the [end-to-end spike](../spikes/electron-e2e/README.md), so they need no Node install   |
| **DevTools port in releases**       | Accepted, as T3 Code accepts it                                                                                                                       | Chosen by the owner on 2026-12-01, after the [end-to-end spike](../spikes/electron-e2e/README.md). None of the nine fuses in Electron's documentation turns `--remote-debugging-port` off. Whoever starts the app with it gets an unauthenticated DevTools port on 127.0.0.1. The spike reached the app's window through it, and did not try embedded tabs. End-to-end tests can attach to a release build this way. How a test run stays out of the owner's focus is open for Phase 1 |
| **Council reviewers**               | Claude, a GPT model through Codex, and Gemini                                                                                                         | The three vendors the author has access to                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **Arabic interface text**           | Written and reviewed by the author                                                                                                                    | A native speaker reviews every string                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Phone transport**                 | A direct connection from a native app, over the home network or the person's own Tailscale                                                            | Chosen by the owner on 2026-12-23. It needs no server of ApplyCalm's                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Open decisions

| Decision                                 | Recommendation                  | Why                                                                                                                                                                                                                                                                                                                                                |
| :--------------------------------------- | :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Harnesses that need Node**             | Decide in Phase 2               | Some agents' ACP programs are published only as npm packages. Codex needs none, since ApplyCalm drives it through its own app server. Run them with the Node inside Electron, or support only harnesses that ship a binary                                                                                                                         |
| **Sign in with ChatGPT details**         | Decide with the Phase 2 sign-in | Whether a new open-source app OpenAI has not listed qualifies, which OpenAI's pages leave unclear. Where the token is kept: OpenAI's terms require it to be local and under the person's control. Which Codex home it is given to. Whether the button carries OpenAI's branding, which PRD §6.6 rules out ([ARCHITECTURE §3.5](./ARCHITECTURE.md)) |
| **A harness the user already installed** | Decide in Phase 2               | The lockdown probe result is for one exact version. Either ApplyCalm always runs its own pinned copy and reuses the user's sign-in, or it runs the user's copy only when the version matches a tested one                                                                                                                                          |
| **Trademark check**                      | Before the developer release    | Trademark registers and the app stores have not been searched for "ApplyCalm"                                                                                                                                                                                                                                                                      |
