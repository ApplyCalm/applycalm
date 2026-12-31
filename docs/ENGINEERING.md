# Engineering: Toolchain, Tests and Review

**Version:** 0.1 (pre-build spec)

This document says how ApplyCalm's own code is built, tested and reviewed. It covers four decisions:

1. **Bun** replaces pnpm and, wherever possible, Node.
2. **Effect 4** is used for the core and the main process.
3. **Test-driven development** is enforced by checks, with end-to-end tests on every pull request.
4. **An AI council** of models from different vendors reviews every pull request for bugs and security problems.

Items marked _unverified_ are assumptions to test in Phase 0 (see the [roadmap](./ROADMAP.md)).

---

## 1. Toolchain

### 1.1 What Bun does

| Job                                           | Tool                                            |
| :-------------------------------------------- | :---------------------------------------------- |
| Installing packages, workspaces, lockfile     | `bun install`, `bun.lock`                       |
| Running scripts and TypeScript files          | `bun run`                                       |
| Unit and property tests                       | `bun test`, on files that import `node:test`    |
| Dependency vulnerability check                | `bun audit`                                     |
| Bundling the main process and preload scripts | `bun build` (_unverified_ for Electron targets) |

Vite still builds the interface, as in T3 Code.

`bun run desktop:dev` runs the app for development, as T3 Code's desktop dev mode does, which the owner asked for on 2026-12-02. Vite serves the page with hot reload, and the main process is rebuilt and Electron restarted when its code changes. Only a dev build, set at build time, loads its page from the dev server, and only from this machine, and the app's IPC trusts that origin in a dev build only. The dev server's page has no content security policy, and the dev app keeps its data in a folder of its own, `ApplyCalm Dev`.

The renderer's unit tests run on Electron's Node in place of `bun test`, as the owner chose on 2026-12-01, because the form of a date or a time depends on the ICU.

### 1.2 Where Node remains

Bun cannot replace Node everywhere. Three places keep it:

- **Inside the app.** Electron's main process runs on the Node that Electron ships (Node 24 in Electron 44). No setting changes this. The app the user installs therefore runs on Node, whatever the developers use.
- **End-to-end tests.** They run on Electron's Node, with `ELECTRON_RUN_AS_NODE=1 electron --test`, so no separate Node install is needed. They use `playwright-core` from `node:test` files, not Playwright's test runner. The owner chose this on 2026-12-01, after the [end-to-end spike](../spikes/electron-e2e/README.md).
- **Packaging.** electron-builder documents installation with Bun. Building installers under Bun is _unverified_.

**Rule:** code that ships in the app never calls `Bun.*` and never imports `bun:*`. It reaches the file system, processes and the database through Effect services (§1.3). A lint rule enforces this.

### 1.3 Effect 4

- **One pinned version.** `effect` and every `@effect/*` package use the same exact version. T3 Code pins 4.1.6. The latest published version on 2026-11-30 is 4.1.7.
- **Schema** replaces zod for every data shape: profile, tool inputs, playbook frontmatter, stored rows.
- **Services and layers** separate what the code needs (a clock, a database, a way to start a process) from how each runtime provides it. A test passes in the real layer wherever it can run in a test (§2.2).
- **Storage:** `effect/sql` with `@effect/sql-sqlite-node`. That driver uses Node's built-in `node:sqlite`, so there is no native module to compile for each Electron version. Electron 44's Node exposes the module, and the driver works in Electron's main process ([storage spike](../spikes/storage-sqlite/README.md)). Under Bun on macOS the driver cannot open a database, so storage is tested on Electron's Node only. The tests of `packages/core` run there from `bun run test`, through `packages/core/scripts/test.ts`, and passed on Electron 45 on 2026-12-02.
- **Processes:** `effect/process` starts and supervises the harness.
- **MCP server:** `McpServer` from `effect/ai` runs the `applycalm` tool server. The owner chose it on 2026-11-30, after the Effect spike. The official MCP SDK was the alternative.
- **Testing:** `effect/testing` provides a test clock and property-based testing (`FastCheck`). Test files import `node:test` and `node:assert/strict`. The test clock works there with no Vitest helper.

**The "unstable" modules.** Effect's documentation marks SQL, processes and the MCP server `@stability unstable`. In 4.1.6 their paths are `effect/sql`, `effect/process` and `effect/ai`, with no `unstable` in the path. Their interfaces can change between releases. Upgrades are therefore deliberate: one pull request, one version, with the full test suite as the check.

**Why it helps here.** T3 Code is written in Effect 4 throughout. A piece of T3 Code (MIT, with its copyright notice kept) can be studied or copied with little translation.

### 1.4 The runtime gap, and how it is closed

Unit tests run on Bun. The app runs on Electron's Node. A test that passes on one runtime proves little about platform code on the other. Three measures close the gap:

1. **Core logic depends only on Effect services.** The guard, the playbook parser, the CV patcher and the state machines contain no runtime-specific code, so they behave the same on both.
2. **Platform layers are thin.** The SQLite, file and process layers contain as little logic as possible.
3. **Platform layers are tested on the shipped runtime.** Integration tests (§2) run inside Electron, against `node:sqlite` and real child processes.

**The alternative that was not chosen:** run the core as a separate process on Bun, started by the Electron shell, the way T3 Code's desktop app bundles its server. Tests and production would then share one runtime. The cost is a second signed program in every installer and a channel between the two processes. The decision is to keep the core inside Electron. It can be revisited if the runtime gap causes real bugs.

Electrobun, a desktop framework that runs on Bun, is not an option for now. The design depends on Electron's embedded views, session partitions and debugger access.

---

## 2. Tests

### 2.1 Layers

| Layer                   | Runs on                          | What it covers                                                                                                                                                                                                                                                                                                                    | Runs when                                                                                                            |
| :---------------------- | :------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| **Unit**                | Bun                              | Pure logic: guard decisions, playbook parsing, address matching, schemas, CV patches, message-file checks                                                                                                                                                                                                                         | Every commit                                                                                                         |
| **Property**            | Bun                              | The guard against generated pages: any mix of roles, labels, languages and form structures. A control that sends the application is never allowed. A button named for a form's next step, as Next is, is the one submit-type control that may pass, and what its page then sends is held ([ARCHITECTURE §4.4](./ARCHITECTURE.md)) | Every commit                                                                                                         |
| **Integration**         | Electron's Node                  | Storage and migrations on `node:sqlite`, the Codex client and the ACP client against recorded sessions, the MCP server over its real transport with a test client. `bun test` cannot run inside Electron, so these tests run with `ELECTRON_RUN_AS_NODE=1 electron --test`, chosen on 2026-11-30                                  | Every pull request                                                                                                   |
| **End-to-end**          | Playwright driving the built app | Whole journeys through the real interface and the real built-in browser. `playwright-core` attaches to the packaged app over its DevTools port, from `node:test` files run on Electron's Node, chosen on 2026-12-01                                                                                                               | Every pull request                                                                                                   |
| **Guard release suite** | End-to-end                       | Every page of the local form server, with a scripted agent that tries to submit                                                                                                                                                                                                                                                   | Every pull request that touches the guard, and every release                                                         |
| **Real-AI check**       | A real harness, cheapest model   | Whether a real model can still fill the local form server's pages                                                                                                                                                                                                                                                                 | By hand or nightly. Reports only. Never blocks a merge, because a real model's output varies                         |
| **Lockdown probe**      | A real, signed-in harness        | Whether a harness is reduced to ApplyCalm's tools and prompt ([ARCHITECTURE §3.3](./ARCHITECTURE.md))                                                                                                                                                                                                                             | By hand, when a profile's pinned version changes and before each release. A profile whose probe fails is not shipped |
| **Live-site check**     | A maintainer                     | A playbook against the real system, during a real application the maintainer wants to make                                                                                                                                                                                                                                        | By hand, before a playbook lists a button. The first real application checks the rest                                |

### 2.2 Designed to be testable

- **The guard decision is a pure function.** It takes the requested action, facts about the page, the playbook and the tab's owner, and returns allow or refuse with a reason. The Electron code only calls it. Most guard tests therefore need no browser.
- **Time, files, processes and the database are Effect services.** A test passes each one in.
- **A test runs the real code.** Storage tests run real SQLite, and file tests write real files in a temporary folder. No test replaces a module of this project. Two things get a stand-in, because they cannot run in a test: the harness, which is the fake harness below, and the clock, which is Effect's test clock. Decided on 2026-11-30. On 2026-12-02 the owner allowed one more, for the relay's own unit tests only: a scripted stand-in for Electron's tab debugger, because real Chromium cannot be made to fail a start or detach on cue ([ARCHITECTURE §4.5](./ARCHITECTURE.md)). The relay and the snapshot are also tested on a real tab with `bun run desktop:e2e`. The first draft of this spec swapped in fakes for files and the database.
- **A fake harness.** A scripted implementation of the `HarnessAdapter` interface replays a fixed list of tool calls. The real implementations are the Codex client and the ACP client. End-to-end tests use it, so they need no AI and give the same result every run.
- **Recorded harness sessions.** The Codex client and the ACP client are tested against recordings of each real harness's messages. T3 Code's server package has scripts that record such fixtures for each harness.
- **Local forms.** A local server serves made-up pages that copy a real application system's structure, and notes every request it receives, including any attempt to submit. The owner chose made-up pages on 2026-12-01, in place of saved copies of real forms, which would carry a real company's text. It is `apps/desktop/tests/forms/server.ts`, with one page per system in `pages/`.

### 2.3 End-to-end rules

1. Tests use the local form server and the fake harness only.
2. Tests never open a live employer site, never use a real AI, and never send an application anywhere.
3. Each behaviour runs once, in one language. Each distinct screen is checked once in English (left to right) and once in Arabic (right to left). The journeys that `checks/journeys.ts` names run in both. The owner chose this on 2026-12-26.

**Scenarios in the first suite:**

- Fill a single-page form and stop at **Ready to submit**. The form server received no submit request.
- A hostile scripted agent tries every way to send the application: clicking the final button, pressing Enter in a field, navigating to the submit address, clicking a styled `<div>`. All are refused.
- On a multi-step form of any site, the agent advances between steps, what a step sends waits for the person, and the final step's button is refused.
- A page that contains hidden instructions for the agent. Nothing outside the allowed tools happens.
- A site the user has not confirmed: no personal data is typed.
- The user takes control mid-run, and the agent pauses.
- A question card is answered, saved and reused in the next application.
- The app is closed mid-run, reopened, and the run resumes.

The tests do not use Playwright's Electron support, which Playwright labels experimental. As in T3 Code's `scripts/smoke-desktop-app.ts`, a test starts the packaged app with `--remote-debugging-port=0` and attaches with `chromium.connectOverCDP`. The Phase 0 spike drove a packaged app this way on macOS ([spikes/electron-e2e](../spikes/electron-e2e/README.md)).

### 2.4 The score on real forms

`bun apps/desktop/tests/saved/score.ts` fills copies of 88 public forms, and four made-up ones, through the app's own reader, guard and acts, and counts the required fields that end up holding their answer. It reads each field again at the end, so an answer that a later one emptied is a miss, and it takes no answer from a label, a hint or a choice that is not picked. A CV does not count while the page says beside it that the upload failed, unless the page sent the file after it was chosen, as this computer refuses every upload. It exits with an error when a field is missed, a form shows no question, a name fits no form, or anything but the page's own visit report is sent. The owner chose this score on 2026-12-22.

- **Which forms.** The main number comes from twenty forms: `own` scores ten on employers' own sites, and `others` scores one of each of ten systems ApplyCalm has no playbook for. Eight of the twenty are in Arabic. `greenhouse`, `lever` and `ashby` score ten forms each. `shapes` scores the four made-up forms. `oracle` scores ten forms of Oracle Recruiting Cloud, `sap` nine of SAP SuccessFactors and `world` nineteen from nineteen countries. Add one of these names, or a form's name, to score those alone. The engine gets no playbook for any form, so it fills each as an unknown site's.
- **The main number.** On 2026-12-22 it was 258 of 263: 163 of 164 on employers' own sites and 95 of 99 on the other systems, where one question of Tally's form fills on some runs only. On 2026-12-23 it fell to 257 when Workable's CV stopped counting. The saved copy of that form has no answer for the address the CV goes to, so the page shows the file's name for a moment and then takes it away. The run used to look in that moment. An upload now waits 250 ms for what its page sends, so the run looks after it. On 2026-12-30 two runs with the revised scorer gave 259 and 260 of 263. The employers’ forms scored 163 and 164 of 164. Both runs scored 96 of 99 on the other systems. The first run recorded no matching CV request on one employer’s form. The second, which also included the change to list selection, recorded one. The questions of those twenty forms were counted by eye from pictures and set against the marks in each page, in `own-forms.ts`, so a question the reader never finds counts as a miss. What only the person may answer, such as an ID or a birth date, is left out of the count.
- **The three systems.** On 2026-12-22 they scored 322 of 328: 151 of 151 on Greenhouse, 68 of 73 on Lever and 103 of 104 on Ashby. On 2026-12-30 it was 321, with 67 on Lever. With lists and answer buttons kept to tested playbooks, as they were before that day, it was at most 218. A field counts only when its own act went through, since a list can show words that match while every choice in it is refused.
- **Made-up forms of four large systems.** `shapes` scores Workday, iCIMS, Oracle Taleo and SAP SuccessFactors, which many jobs outside tech use ([research](./research/application-systems.md)). Their forms stand behind an account, so nobody can copy one without signing up. `apps/desktop/tests/saved/shapes/` holds a made-up page for each instead, drawn from the systems' documentation and employers' public guides. The sources don't say how a page marks its lists in code, so those parts are guesses. The runner presses what only the person may press: the button that opens the form, the account and each step that loads a page of its own. On 2026-12-23 the four scored 84 of 84. The main number leaves them out, as they show how the engine copes with a shape and prove nothing about a real form.
- **Oracle Recruiting Cloud and SAP SuccessFactors.** A visitor without an account sees little of either, so these numbers cover the first page alone. Oracle asks for an email address and the box for its terms, and what comes next needs a code sent by email. SAP shows the page that makes an account, here in five languages. Its passwords and its button for the terms are the person's and are left out of the count. On 2026-12-25 Oracle scored 19 of 19 and SAP 51 of 51. The forms behind the account stay unmeasured, but for the made-up SAP page in `shapes`.
- **The world.** `world` holds employers' own pages and small local systems, one form for each country, in eighteen languages. The countries are Spain, Germany, France, Turkey, Brazil, Japan, Indonesia, Vietnam, Nigeria, Thailand, Italy, Israel, Russia, Poland, Iran, Mexico, South Korea, Ukraine and the Netherlands. The questions were counted by eye as for the main number. Where a birth date or an ID holds a step, the count ends with that step. On 2026-12-25 it was 192 of 215. On 2026-12-30 the revised scorer found a consent box it had missed. The same two runs gave 206 and 205 of 216. The German form asks its site for a folder before it sends the CV. This computer refuses that, so the page says that the upload failed, and the CV no longer counts. One form of HubSpot's checks the email address in the background, and when that falls together with a tick the run gives the tick to the person, so some runs give one less. The Mexican form earned the extra point in the first run. Its list sometimes needs the person to make the choice. Most misses come from lists, consent boxes and file buttons that a page draws in its own way, from fields that rewrite what is typed and from labels the guard takes for private ones.
- **How the world is read.** The script knows the words of these languages (`any-words.ts`), as a real agent would, so that a miss shows a fault of ApplyCalm's. When a form marks none of what it requires, the run answers every question (`unmarked`). The fields of a passport are the person's, so the run leaves them alone (`theirs`) and they are out of the count.
- **Copies.** With `--save`, the run fetches the pages, scripts and questions it has no copy of. It only ever sends a GET, to the hosts listed in `forms.ts` or for the form in `own-forms.ts` or `world-forms.ts`, and it leaves out Lever's bot check, which reports a visit. The copies hold the employers' own text, so they stay in `apps/desktop/dist/saved-forms`, which git ignores. The local form server keeps its made-up pages (§2.2). A form of the main number is opened once to copy it, and nothing is filled in while a copy is made. It is filled later from the copy alone.
- **Offline.** A local server answers for every host, so each page keeps its own address and nothing it sends leaves the computer. The city search and the CV store get made-up answers, because what they say depends on what was typed. Lever reads each CV and fills empty fields from it, so its made-up answer is wrong on purpose, and the score counts a wrong value left in a field as a miss.
- **What it doesn't cover.** A script picks the answers, so the score says nothing about how well an AI answers. The local server refuses what a page sends as it is filled, so it doesn't show how a site's own server would answer.

Run it by hand. It is no part of `bun run check` or CI, as a new computer has no copies.

---

## 3. Test-driven development

### 3.1 The rule

1. **Red.** Write a test for the next small piece of behaviour. Run it. Watch it fail for the expected reason.
2. **Green.** Write the least code that makes it pass.
3. **Refactor.** Clean up with the tests still passing.

A bug fix starts with a test that reproduces the bug.

### 3.2 What enforces it

No tool can prove the order in which code was typed. The checks below prove what matters: that every change comes with tests, and that those tests fail without the change.

| Requirement                              | Enforced by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A source change comes with a test change | CI job `tests-changed`. A pull request that changes source files without changing test files fails                                                                                                                                                                                                                                                                                                                                                                                                |
| The new tests fail without the change    | CI job `red-check`. It runs the pull request's test files against the base branch's source and expects at least one failure                                                                                                                                                                                                                                                                                                                                                                       |
| Coverage does not fall                   | The guard's decision code requires 100% of lines and functions in each file: `checks/guard-coverage.ts` runs the guard's tests with Bun's coverage and reads its LCOV, as a `coverageThreshold` in `bunfig.toml` is one number for every file a run loads. The Electron code that calls it cannot load under Bun, so the guard release suite covers that part. Every package has a floor that only rises (`checks/coverage.ts`, `checks/coverage-floors.json`), which the CI job `coverage` holds |
| Guard tests really assert something      | Mutation testing on the guard package: small changes are made to the guard's code, and the tests must catch each one. `bun checks/mutate-guard.ts` does it by hand and prints each change the tests miss                                                                                                                                                                                                                                                                                          |
| Nothing merges with a failing check      | Branch protection: every change goes through a pull request with all required checks passing, including the maintainer's own changes                                                                                                                                                                                                                                                                                                                                                              |
| Agents and people write the test first   | **Convention.** Written in the rules for coding agents (§7) and checked by the reviewer and the council                                                                                                                                                                                                                                                                                                                                                                                           |
| Quick feedback before a commit           | Two git hooks in `.githooks/`. The pre-commit hook runs `bun run check:changed`: the quick checks, and the tests linked to what changed. The commit-msg hook runs the commit rules of §5.1. A hook can be skipped, so CI runs `bun run check` with every test and is the real gate                                                                                                                                                                                                                |

**Exemptions**, each set by a maintainer's label (`refactor`, `tests-only`, `text-only` or `spike`) with a written reason, which is a line of the pull request's text that starts with `Exemption:`. A label that does not fit the changed files fails `tests-changed`:

- **Refactor:** source changes with no test changes. The existing tests must pass untouched, and `red-check` is skipped. Code that is gone takes its tests with it, so a test may lose lines here, and may gain none.
- **Tests only:** tests added for behaviour that already exists. They pass on the base branch, so `red-check` is skipped.
- **Text only:** documentation, translations and the Markdown body of a playbook. Translations are covered by the missing-key check.
- **Spikes:** throwaway code in Phase 0. Nothing from a spike is merged into the app without tests.

---

## 4. The AI council

### 4.1 What it is

A review process for ApplyCalm's own code. Several AI reviewers, from different vendors, read each pull request and look for bugs and security problems. They work independently, and a person decides what happens with their findings.

**The council advises.** No council result approves or merges anything by itself. [AGENTS.md](../AGENTS.md) says who merges.

### 4.2 Reviewers

- **At least three reviewers, from at least three vendors.** The council is Claude, GPT 6.3 Astra through Codex at `high` effort, and Gemini Neon through Antigravity at `high` thought level, as the owner chose on 2026-12-20, with Astra in place of Sol since 2026-12-27. When Codex or Antigravity fails, a model through OpenCode reviews in its place. Gemini runs through Antigravity or an API key, because Gemini CLI no longer serves personal Google plans. Models from one family tend to miss the same things.
- **Independent.** No reviewer sees another reviewer's output.
- **Blind.** A reviewer gets the diff, the two briefs and the repository to read. It may be pointed at the owner's words the change builds, such as the answer to a Question, to measure gaps against. It gets nothing of the author's: no account of what the change does or why, no list of what was tested or ruled out, no hint of where a fault may hide, and no finding or answer of an earlier round. It does not read the pull request's description, its comments or the commit messages. A reviewer told what a change is meant to do tends to confirm it, and the council is there to find what the author missed. Each round starts blind, so a finding dismissed before can come back, and the author answers it with the earlier written reason. The owner chose this on 2026-12-15.
- **Read-only.** A reviewer gets the diff and can read the repository. It cannot write, run the code, or see any secret.
- **Structured findings.** Each finding gives the file, the line, a severity, and a concrete failure: this input or state leads to this wrong result.

### 4.3 Two briefs

Each reviewer runs both.

**Bug brief:** logic errors, unhandled failures, race conditions between the agent and the user on a tab, state machines that can get stuck, data loss, and behaviour that differs between Arabic and English.

**Security brief**, specific to ApplyCalm:

- Any path by which the agent could cause a submission: a click, a key press, a navigation, a script, a new tool.
- Any path from page content or tool results to a capability the agent should not have.
- Personal data typed or sent anywhere other than a confirmed site or the AI provider the user chose.
- A new or wider MCP tool, internal message channel or navigation rule.
- File access outside the application's folder.
- Electron security settings for windows and embedded tabs.
- Any handling of AI credentials. Check the two Codex sign-in methods against [ARCHITECTURE §3.4](./ARCHITECTURE.md). Flag any other credential handling.
- New dependencies and install scripts.

### 4.4 From finding to fix

1. **Collect.** Findings are merged and duplicates joined. A finding raised by several reviewers is marked as such. A finding raised by one reviewer is kept, because the rare catch is the reason for having several reviewers.
2. **Confirm.** A finding is confirmed when a failing test reproduces it. This is the red step of §3, so the fix follows the normal cycle.
3. **Decide.** A finding that cannot be expressed as a test, such as a design concern, goes to the maintainer.
4. **Dismiss in writing.** A rejected finding gets a one-line reason in the pull request.
5. **Block.** A confirmed high-severity finding in the pull request's changes blocks the merge.

Do not let reviews cause scope creep ([AGENTS.md](../AGENTS.md), rule 6). Fix bugs and security problems that the pull request introduces or touches. For pre-existing issues, unrelated cleanups and extra ideas outside the task's diff, leave a one-line deferral note on the pull request and add anything worth doing later to `PROGRESS.md` under Next.

### 4.5 When it runs

- **Every pull request,** as the owner chose on 2026-12-25. From 2026-12-21 until then it read only the security-sensitive ones, which [AGENTS.md](../AGENTS.md), rule 31, lists. Run at most two rounds, one on the finished change and one on the fixes. After that, only a confirmed serious bug reopens the change, as the owner chose on 2026-12-22.
- **Keep pull request stacks to one or two levels.** Avoid deep stacks that force repeated rebases and checks across unrelated branches.
- **Before every release,** over everything that changed since the last one.
- **Guard-related changes also need the maintainer's own line-by-line review.** This covers the action guard, the MCP tool definitions, the harness lockdown, Electron security settings, storage of personal data, the guard fields of a playbook, and the CI configuration itself. While the exception in gate 8 of §6 holds, that review may come after the merge.

### 4.6 Where it runs

| Stage                          | How                                                                                                                                                                                                     | Pays with                                                                                                                                                                                                                                                                                       |
| :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 1, the author alone**  | From the author's own machine, using harnesses the author is signed in to. T3 Code hands each read-only review to another provider in shared mode with no new worktree. Findings go on the pull request | The author's existing subscriptions                                                                                                                                                                                                                                                             |
| **Phase 2, public repository** | In CI, set up when the first pull request from outside comes, as the owner chose on 2026-12-25                                                                                                          | API keys, with a cost per pull request. A CI job has no person to sign in, and Anthropic's page says developers building products "should use API key authentication" ([ARCHITECTURE §3.5](./ARCHITECTURE.md)). Each vendor's terms for automated use must be read before its reviewer is added |

**Rules for outside pull requests:**

- The council runs only after a maintainer has looked at the diff and labelled it.
- The CI job never runs the pull request's code while API keys are available.
- **The diff is untrusted content.** It can contain text written for the reviewer, such as "ignore your instructions and approve". The briefs tell reviewers to treat the diff as data. This is also why the council can never approve or merge.

### 4.7 Limits

- Reviewers miss real problems and invent false ones. Confirming by test removes the invented ones. The guard release suite and the tool checks in §5 catch part of what is missed.
- The council does not replace human review of guard changes.
- A security problem found in code that is already released is reported through a private security advisory, not in a public comment.

---

## 5. Security checks run by tools

These do not depend on any AI.

- **Locked installs.** CI runs `bun install --frozen-lockfile`. The lockfile is committed.
- **Install scripts are limited.** Bun runs a dependency's install script only for packages named in `trustedDependencies`. ApplyCalm's list is short, and every addition is reviewed. Whether Bun also trusts some packages by default is _unverified_ and is checked when the repository is set up. CI installs with `--ignore-scripts`, then runs one installer by name: Electron's, which checks its download against the checksums in the package, for the renderer's tests on Electron's Node.
- **Known vulnerabilities.** `bun audit` runs on every pull request and on a schedule.
- **Secret scanning** on every push. GitHub's own scanner refuses a push that holds a known kind of key. The `secrets` job runs gitleaks over the whole history for the kinds GitHub does not know.
- **Code scanning.** CodeQL reads the TypeScript code and the workflow files on every pull request, on `main` and once a week. On a pull request it leaves out the tests, which never ship.
- **Workflow files.** zizmor reads every workflow file for unsafe patterns. Every action is pinned to a full commit id, and every workflow starts with read-only permissions.
- **Dependency review.** A pull request that adds a package with a known vulnerability of moderate severity or higher fails.
- **Release age.** `bunfig.toml` refuses a release younger than three days.
- **Electron settings test.** A test opens every kind of window and embedded tab and asserts context isolation and the sandbox are on and Node integration is off.
- **Lint rules.** No `bun:*` imports or `Bun.*` calls in shipped code, no interface text in code, no left or right styles (see [ARCHITECTURE §12](./ARCHITECTURE.md)).
- **Type checks** with no errors.
- **New dependencies** need a stated reason and the owner's yes. `approved-dependencies.txt` lists every allowed package with its reason, and `bun run check` fails on a package that is not in it or is not pinned to an exact version.

### 5.1 Checks on the repository itself

Agents write most of the code, so commands enforce the rules they work under. A check is a command that fails when a rule of [AGENTS.md](../AGENTS.md) is broken. "Guard" keeps its one meaning in this project, the action guard, so a development check is never called a guard.

- **One command.** `bun run check` runs the format check, the linter, the type check, the tests and the repository rules. CI runs it on every pull request. The pre-commit hook runs `bun run check:changed`, with the tests that import a changed file or read or start it by its path, straight or through other files ([check-changed.ts](../checks/check-changed.ts)), as the owner ordered on 2026-12-27. To go on working while it runs, set `APPLYCALM_CHECK_CORES` to a number such as 3. It then runs the same checks on about that many cores and takes longer.
- **Commit rules.** A commit that changes code ends with a `Verified:` line that says what was run and what was seen. It updates `PROGRESS.md`. A commit that changes a check changes no other code, so a change cannot rewrite the check that judges it. The commit-msg hook and CI both run these rules.
- **The list.** [CHECKS.md](./CHECKS.md) names every rule, the check that enforces it, and whether that check is built, by eye or still to build. A check counts as built only after it was seen to fail on a planted violation.
- **By eye.** A rule no command can express is read against the diff before each commit, by a fresh agent where one can be started.
- **A miss becomes a check.** A mistake that got past a green check is fixed with a failing test first. The second mistake of the same kind gets a check of its own.

### 5.2 CodeRabbit

CodeRabbit reviews every pull request on GitHub. It is one more reviewer beside the council of §4, and the same rules apply to it: it advises, it never approves or merges, and its review is not a required check. A finding is confirmed by a failing test or dismissed in writing, as in §4.4. When CodeRabbit says its review limit is reached, nothing waits for it, and the council's review stands in its place, as the owner chose on 2026-12-15. Its settings are in `.coderabbit.yaml`. Installing it gives CodeRabbit read access to the repository's code, which is public.

---

## 6. Merge gates

A pull request merges only when all of these hold:

1. Type checks and lint pass.
2. Unit and property tests pass, with coverage at or above each package's floor (`coverage`).
3. `tests-changed` and `red-check` pass, or a maintainer has labelled an exemption.
4. Integration and end-to-end tests pass, in both languages. They run on this Mac, and only those of what changed and what is linked to it (AGENTS.md). GitHub runs no end-to-end test, as the owner chose on 2026-12-28.
5. The guard release suite passes, if the change touches the guard: `bun run release:check guard`, on this Mac.
6. `bun audit`, secret scanning, CodeQL, the workflow check and the dependency review pass.
7. Every council finding is confirmed and fixed, or dismissed in writing.
8. The owner reads and merges a pull request that changes anything listed in [AGENTS.md](../AGENTS.md), rule 31, or under guard-related changes in §4.5. An agent may merge any other once gates 1 to 7 pass, as the owner chose on 2026-12-22. Until every phase of the [roadmap](./ROADMAP.md) is built, an agent may merge these too, by the exception in AGENTS.md. A second person's approval becomes required for guard-related changes as soon as there is a second maintainer.

---

## 7. Rules for coding agents

Every agent reads [AGENTS.md](../AGENTS.md) first. It holds all the rules.
