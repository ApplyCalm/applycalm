# Checks: what enforces each rule

**Version:** 0.1

Agents write most of ApplyCalm's code. A rule an agent can break without anything failing will be broken. This file lists every rule of [AGENTS.md](../AGENTS.md), the check that enforces it, and the state of that check.

A check is a command that fails when a rule is broken. The action guard is a part of the product and is not a check ([ARCHITECTURE §4](./ARCHITECTURE.md)).

The rules come from two places: [ENGINEERING.md](./ENGINEERING.md), and the `building-stack` skill, whose rules were written for products that agents build.

## States

| State     | Meaning                                                                                         |
| :-------- | :---------------------------------------------------------------------------------------------- |
| built     | The check exists, and it was seen to fail on a planted violation run through the real command   |
| in CI     | The job exists and passed on the repository. Nobody has yet seen it fail on a planted violation |
| by eye    | No command can express the rule. The diff is read against it before each commit                 |
| not built | The check is planned. The row says what must exist first                                        |

## Where the checks run

| Place           | What runs                                                                                            |
| :-------------- | :--------------------------------------------------------------------------------------------------- |
| Pre-commit hook | `bun run check`: format, lint, types, tests and repository rules                                     |
| Commit-msg hook | The commit rules: the `Verified:` line, the judge rule and the handover rule                         |
| CI, `Check`     | `bun run check`, then the commit rules on every commit of the pull request                           |
| CI, `Security`  | `bun audit`, gitleaks over the whole history, zizmor on the workflow files, and dependency review    |
| CI, `CodeQL`    | GitHub's code scanner on the TypeScript code and the workflow files                                  |
| GitHub          | Secret scanning with push protection, Dependabot alerts and updates, and the branch rules on `main`  |
| CodeRabbit      | A review on every pull request. It advises and blocks nothing ([ENGINEERING §5.2](./ENGINEERING.md)) |

A hook can be skipped with `--no-verify`. CI runs the same commands, and the branch rules on `main` require its jobs.

## Rules that are checked today

The number is the rule's number in AGENTS.md.

| Rule                                    | Check                                                                                                                                                                                                                                                                                              | State and evidence                                                                                                                                                                                                                                                                                                                                                                                              |
| :-------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4. Keep `PROGRESS.md` current           | `checks/progress.ts`, and the handover rule in `checks/commit.ts`                                                                                                                                                                                                                                  | built. `bun run check:repo` printed `PROGRESS.md: [handover] The heading "## Next" is missing.`                                                                                                                                                                                                                                                                                                                 |
| 7. Commit finished work only            | The lint rule `no-warning-comments`                                                                                                                                                                                                                                                                | built for TODO markers. `bun run lint` printed `error eslint(no-warning-comments)`. Stubs and commented-out code are by eye                                                                                                                                                                                                                                                                                     |
| 9. Write TypeScript only                | `checks/one-language.ts`                                                                                                                                                                                                                                                                           | built. `bun run check:repo` printed `planted/report.py: [one-language] This file is not TypeScript.`                                                                                                                                                                                                                                                                                                            |
| 10. Format with the formatter           | `oxfmt --check` over every folder except the copied skills in `.agents/skills/`                                                                                                                                                                                                                    | built. `bun run fmt:check` listed `planted/two.ts`, a new folder at the root                                                                                                                                                                                                                                                                                                                                    |
| 11. Keep the strict settings            | `tsc` with the strict options of `tsconfig.json`, and `oxlint` with types                                                                                                                                                                                                                          | built. `bun run lint` printed `no-explicit-any`, `no-non-null-assertion` and `no-floating-promises`. `bun run typecheck` printed `TS2322`                                                                                                                                                                                                                                                                       |
| 12. Ask before a dependency             | `checks/pins.ts` reads every package.json and `approved-dependencies.txt`                                                                                                                                                                                                                          | built. `bun run check:repo` printed `"left-pad" has the version "^1.3.0", which is not an exact version.` and the line for the approved list                                                                                                                                                                                                                                                                    |
| 15. Keep secrets out                    | gitleaks in CI, GitHub push protection, CodeQL                                                                                                                                                                                                                                                     | in CI                                                                                                                                                                                                                                                                                                                                                                                                           |
| 20. Never weaken a check                | The judge rule in `checks/commit.ts`, and the code owners file                                                                                                                                                                                                                                     | built. See "Commit rules" below. That a check was made weaker is by eye, and the owner reviews every change to a judge path                                                                                                                                                                                                                                                                                     |
| 16. The guard is tested in full         | `checks/guard-coverage.ts` runs the tests in `packages/browser-engine/tests/guard` with Bun's coverage. It refuses a file of `packages/browser-engine/src/guard/` with a line or a function they do not run, or one none of them loads                                                             |
| Migrations only add                     | `checks/migrations.ts` reads each `sql` statement of `packages/core/src/migrations/` and refuses a `DROP` or a `RENAME`. It refuses a migration that `origin/main` holds and the branch changes or removes                                                                                         |
| 21. Run what you changed                | The `Verified:` rule in `checks/commit.ts`                                                                                                                                                                                                                                                         | built. See "Commit rules" below. That the line is true is by eye                                                                                                                                                                                                                                                                                                                                                |
| 27. No Bun in shipped code              | The lint rules `no-restricted-imports`, `no-restricted-globals` and `no-restricted-properties`, on `apps/*/src/` and `packages/*/src/`                                                                                                                                                             | built. `bun run lint` printed `'bun:sqlite' import is restricted from being used by a pattern` and `Unexpected use of 'Bun'` for a planted `apps/desktop/src/planted.ts`                                                                                                                                                                                                                                        |
| 23. Message files are whole             | `checks/messages.ts`: every language has English's keys and no others, no message is empty, the code uses every English key and names no other, and no key is built at run time                                                                                                                    | built. `bun run check:repo` printed `The key "settings.appearance.dark" is missing.`, `No code uses the key "settings.unused".` and `A key is built at run time.` for three planted faults in `apps/desktop`                                                                                                                                                                                                    |
| 23. No words in screen code             | The lint rule `react/jsx-no-literals` on JSX text under `apps/*/src/` and `packages/*/src/`, and `checks/screen-text.ts` on the attributes a person reads, such as `aria-label`, `title`, `alt` and `placeholder`                                                                                  | built. For a planted section in `App.tsx`, `bun run lint` printed `Disallow literal text as JSX children` twice, and `bun run check:repo` printed `Line 71 writes words into an attribute a person reads: aria-label="Settings"` and the same for `title={"Language"}`                                                                                                                                          |
| 23. Start and end, never left and right | `checks/logical-layout.ts` reads the classes and styles in `apps/*/src/` and `packages/*/src/` and their style sheets, and refuses a class such as `ml-2` or `text-left` and a property such as `margin-left` or `left:`                                                                           | built. `bun run check:repo` printed `Line 36 names left or right: ml-2`, the same for `text-left`, and `Line 60 names left or right: margin-left: 0;` for plants in `ChoiceGroup.tsx` and `styles.css`                                                                                                                                                                                                          |
| 25. Tokens and the one icon set         | `checks/tokens.ts` reads `apps/*/src/renderer/` and `packages/*/src/`, apart from the tokens' sheet `packages/ui/src/styles.css`. It refuses a colour or a pixel value in an arbitrary value, a style or a sheet, a hand-drawn `<svg>`, an SVG file in a sheet and an icon set other than lucide   | built. For plants in `App.tsx` and `styles.css`, `bun run check:repo` printed `draws an icon by hand: <svg`, `writes a colour, not a token: #123456`, `takes an icon from another set: @phosphor-icons/react`, and the same for `13px`, `3px` and `#fff`                                                                                                                                                        |
| 18. Same answer every time              | `checks/steady-tests.ts` reads the tests under `apps/` and `packages/`, and refuses `test.skip`, `test.only`, `todo`, `{ skip: true }`, `{ only: true }`, `t.skip()`, a retry setting, `waitForTimeout` and an awaited sleep. The tests under `checks/` hold these faults as data and are not read | built. `bun run check:repo` printed `Line 27 skips, focuses or leaves a test unfinished` and `Line 29 retries or waits a fixed time` for two plants in `apps/desktop/tests/main/asset-path.test.ts`                                                                                                                                                                                                             |
| 26. IPC input is parsed with a schema   | The lint rules `no-restricted-imports` and `no-restricted-properties`: under `apps/*/src/`, only `apps/desktop/src/main/ipc.ts` may import or call `ipcMain`, and that file takes a schema for every handler                                                                                       | built. `bun run lint` refused a planted `apps/desktop/src/main/planted.ts` with `'ipcMain' import from 'electron' is restricted`, `'ipcMain.handle' is restricted` and `'electron.ipcMain' is restricted`, and passed the same text as `ipc.ts`                                                                                                                                                                 |
| Paths and commands in AGENTS.md         | `checks/agents-file.ts`                                                                                                                                                                                                                                                                            | built. `bun run check:repo` printed ``AGENTS.md: [agents-file] It names the file `docs/CHECKS.md`, which does not exist.``                                                                                                                                                                                                                                                                                      |
| 25. Every page measured                 | `apps/desktop/tests/e2e/measured.e2e.ts` with `measure.ts` and axe-core 4.14.1, run by `bun run desktop:e2e`. It opens every preview page at 1280 by 800 and 960 by 640, in light and dark, in English and Arabic, with the test window never shown                                                | built. A test plants one fault of each kind in the live Workspace page and sees each one reported, such as `2 first-level headings, not one`, `axe button-name` and `Console error: A planted error`. It runs by hand, because CI has no macOS job yet                                                                                                                                                          |
| 30. Every screen reviewed as a designer | `apps/desktop/tests/e2e/shown.ts` reviews the app's page with the judges of `design.ts` at each wait of an end-to-end test. `checks/design-review.ts` refuses a wait in those tests that skips it                                                                                                  | built. `shown.e2e.ts` plants a paragraph 2 px off its column and sees the review fail on `"Saffron Pay"`, off one line. For a planted `planted.e2e.ts`, `bun run check:repo` printed `[design-review] Line 2 waits without the design review: await page.getByRole("heading").waitFor();`                                                                                                                       |
| Known vulnerabilities                   | `bun audit`, dependency review, Dependabot alerts                                                                                                                                                                                                                                                  | in CI. `bun audit` ignores GHSA-g3hv-75wg-m249 until `electron-builder` depends on `minimatch` 11.0.1 or later, as the owner chose on 2026-11-30. It ignores GHSA-c859-jr93-m5j4 until `electron-builder` depends on `minimatch` 11.0.8 or later, as the owner chose on 2026-12-02. It ignores GHSA-c6wh-w8c3-cv3g until `electron-builder` depends on `glob` 15.0.0 or later, as the owner chose on 2026-12-05 |
| Workflow files are safe                 | zizmor, and CodeQL's `actions` language                                                                                                                                                                                                                                                            | built for zizmor. Its first run on GitHub failed with `warning[dependabot-cooldown]: insufficient cooldown in Dependabot updates`, a real fault in `.github/dependabot.yml`. CodeQL is in CI                                                                                                                                                                                                                    |
| A change reaches `main` by pull request | The branch rules on `main`: a pull request, all seven CI jobs, no force push, no deletion, and nobody may bypass them                                                                                                                                                                              | built. A direct push was refused with `GH013: Repository rule violations found for refs/heads/main`, `Changes must be made through a pull request.` and `7 of 7 required status checks are expected.`                                                                                                                                                                                                           |
| Releases younger than three days        | `minimumReleaseAge` in `bunfig.toml`                                                                                                                                                                                                                                                               | built. `bun install` refused `effect` 4.1.7 with `blocked by minimum-release-age: 259200 seconds`                                                                                                                                                                                                                                                                                                               |

### Commit rules

The commit-msg hook runs `checks/run-commit.ts` on the staged files and the message. CI runs it on every commit of a pull request. A commit that changes only documents is not judged. Both were seen to block a real commit on 2026-11-30:

- A commit of `package.json` and `bun.lock` with the message "Add the root workspace" was refused with ``[verified-line] The commit changes code (bun.lock) and its message has no `Verified:` line.`` and `[handover] The commit changes code and leaves PROGRESS.md as it was.`
- A commit of `checks/pins.ts` and `bun.lock` was refused with `[judge] The commit changes a check (checks/pins.ts) and the code it judges (bun.lock).`

### The spikes

Code under `spikes/` is thrown away after it answers its question, so the linter's size limits and its rules against `any`, casts and `!` are off there. The formatter, the rest of the linter, the type check and the pin check still apply.

### The copied skills

The skill folders in `.agents/skills/` are copies of other people's skills, kept as they were published apart from the changes their `README.md` lists. The formatter skips them, because it renumbers Markdown lists and `pstack-unslop` numbers its rules with gaps on purpose. The owner approved this exception to rule 10 on 2026-11-30. The folder's own `README.md` is still formatted.

### The copy of T3 Code's Codex client

`spikes/codex-lockdown/codex-app-server/` is T3 Code's Effect client for `codex app-server`, copied with its MIT notice and changed only by the formatter. Six style rules of the linter are off for that folder: `consistent-return`, `no-underscore-dangle`, `no-unnecessary-type-arguments`, `no-unnecessary-type-assertion`, `switch-exhaustiveness-check` and `consistent-function-scoping`. They would make the copy differ from T3 Code's source. The owner approved this on 2026-11-30.

### The React plugin

The linter's React plugin carries `react/jsx-no-literals`. Its rule `react-in-jsx-scope` is off, as the owner approved on 2026-12-01: it asks for `import React` in every JSX file, which React 16's JSX transform needed and React 19's automatic transform does not.

## Rules that are by eye

Read the diff against each row whose trigger matches. A fresh agent, given only the diff and this table, does the reading where one can be started.

| Rule                                                   | Trigger                            | What wrong looks like                                                                                                                                           |
| :----------------------------------------------------- | :--------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Stay inside this folder, and out of the owner's way | Any command run, any window opened | A command that stops or removes something this project did not create. A global install. A window that takes the keyboard focus or makes its app the active one |
| 2. Read the code first                                 | Any claim about the code           | A sentence about what the code does, written without opening the file                                                                                           |
| 3. Only the owner changes the product                  | A change under `docs/`             | A spec changed to match the code, with no decision by the owner                                                                                                 |
| 5. Three tries, then ask                               | A check that stays red             | A fourth guess. An expected value changed to match the code                                                                                                     |
| 6. Do only what the task says                          | Any diff                           | A file the task did not need. An option nothing passes. An abstraction with one user                                                                            |
| 8. Made-up data only                                   | A fixture, a seed or a screenshot  | A real name, address, CV or application                                                                                                                         |
| 25. A shared part where one exists                     | A new control in a screen          | A `<button>`, `<input>`, `<select>` or `<textarea>` drawn in a screen where a part of `packages/ui` draws it. The owner chose on 2026-12-01 to read this by eye |
| 13. Comments say why                                   | A new comment                      | A comment that repeats the code. A comment longer than three lines. A comment that defends a workaround                                                         |
| 14. Never hide a failure                               | A `catch`, a default value         | An empty catch. A catch that logs and carries on. A default in place of a failed result                                                                         |
| 17. A test sits where its code is                      | A new test file                    | A test beside its source file. A test whose source file is gone                                                                                                 |
| 19. Test the real code                                 | A test file                        | A module of this project replaced in a test. A second stand-in for the harness or the clock                                                                     |
| 22. A miss becomes a check                             | A bug fix                          | A fix with no test that would catch the mistake again                                                                                                           |
| 28. The guard is never a side effect                   | A change near the guard            | A change to the guard, a tool definition, the lockdown or the restricted-site list inside another task                                                          |
| 29. Build what T3 Code has                             | A feature, or the T3 map           | A T3 Code feature left out with no reason in its row. A feature built without reading its row and T3 Code's source                                              |
| 30. Read each changed screen as a designer             | A change to a screen               | A hand-off for a screen whose pictures changed that names no picture read, or no flaw seen and what was done                                                    |
| 31. The council on every code pull request             | A pull request that changes code   | A merge asked for before three vendors reviewed the diff. A finding left with neither a failing test nor a written dismissal on the pull request                |

## Checks to build with the first app code

Each is built in a commit of its own and seen to fail on a planted violation before it counts.

| Rule                               | The check                                                                                                                                                     | Needs first        |
| :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------- |
| 16. Write the test first           | The CI jobs `tests-changed` and `red-check`, and a coverage floor per package that only rises ([ENGINEERING §3.2](./ENGINEERING.md))                          | The first package  |
| 23. Every word from a message file | A planted third language that works from its file alone. The checks of the message files, of words in screen code and of left and right are built             | The first screen   |
| 24. Light, dark and system         | A test that the control offers three choices by name with one current, that each choice survives a restart, and that every token has a light and a dark value | The first screen   |
| 25. A journey for every screen     | A Playwright test per screen that uses its controls and asserts the result, in both languages ([ENGINEERING §2.3](./ENGINEERING.md))                          | The first screen   |
| 26. A check on every entry point   | A check that every `ac_` tool declares a schema for its input. The IPC half is built                                                                          | The first tool     |
| Layers                             | An import check: the core imports no Electron code, and a package imports another only through its entry file                                                 | The second package |
| Unused code                        | A tool that fails on an unused file, export or dependency. knip is the candidate, and it needs the owner's yes                                                | The first package  |
| Electron settings                  | A test that every window and embedded tab has context isolation and the sandbox on, and Node integration off ([ENGINEERING §5](./ENGINEERING.md))             | The Electron shell |

### What the measured pass measures

Each line is a fault that fails the pass:

- Text or an icon with too little contrast, in either appearance.
- A page inside the frame that shows no navigation, or a frame that does not name the product. Under 1200 px the sidebar hides behind its button, which counts as the navigation. A test opens that sidebar over the panes and measures it there.
- A date, a time or a number in the machine's form.
- A page that scrolls sideways. Text that is cut off or sits over other text. Text an ellipsis cuts at its beginning, as a right-to-left line does to an English title. Text that takes its direction from its own words and stops short of the page's start edge, as an English paragraph did in Arabic. A field is left out, because its text starts where typing does. Text heavier than 500, apart from the open application's role and a site's own page, as the brief's weights allow. Icons in more than one size.
- Text under 12 px, or body text under 13 px.
- More than one first-level heading, or a skipped heading level.
- An icon-only control with no name. Two fields in one form with the same label.
- More than one current entry in a menu or a tab row.
- Any finding of the accessibility scanner.
- A console error, or a request that fails.
- On an Arabic page, an element that is not mirrored from its place on the English page, or a pointing icon that is not flipped.
- A picture that differs from the one the owner approved in `docs/design/approved/`, or a page with no approved picture. A pixel counts as changed when a channel differs by more than 2 levels of 255, because the antialiased end of a border came out 1 or 2 levels apart in one run of four. Before each picture the pass stops every animation at its first frame and hides scrollbars, which macOS shows for a moment after a scroll. The owner chose this on 2026-12-01, and the pictures are replaced only with the owner's yes.

### What the design review finds

`shown(locator)`, `shownAt(page, address)` and `shownWhen(page, test)` wait as `waitFor`, `waitForURL` and `waitForFunction` do. Then they review the app's own page, or a dev build's page, once its fonts have loaded and every animation that ends has ended. An animation that would still run when the wait's limit is up fails the wait at once. A screen it passed in a run is not reviewed again. A site's page in the tab is not reviewed. Each line is a fault that fails the test:

- A row without the border its siblings have. The row at the end of the line, the chosen row and the row before it may drop it. A row with a part its siblings lack is still a row of their list. One row framed on every side, such as a chip beside plain text, frames only itself.
- A block or its text a few pixels off the line its neighbours share. An indented block, a row its column sets at the centre or the end, and a message pushed to its end are left out. A control with the pointer on it is read with its fill and without, and passes when either lines up.
- Text of one size side by side on one row, whose middles stand a few pixels apart.
- Rows of one list at uneven gaps.
- Corners that no edge, fill or shadow shows.
- A field whose faintest edge shows under 3 to 1 against what it sits on. A block around the field is its frame only when it draws all four sides or a fill, and the field fills at least half its width and half its height.
- A card inside a card.
- A part past the edge of its panel. A part that floats, such as a menu, may lie over it.
- A corner off the scale 0, 4, 6, 10 and 14 px, at any of the four corners, or a space between rows or columns off the 2 px steps.

The accessibility scanner, the pictures and the other measures stay in the measured pass. Claude chose these on 2026-12-04 (PROGRESS.md, Questions 36).

## Known gaps

- A pull request runs the checks from its own branch, so it can change a check. The judge rule keeps that change in a commit of its own, and the code owners file asks the owner to review it.
- A commit by `dependabot[bot]` skips the commit rules, because Dependabot cannot write a `Verified:` line. Anyone can set that author name on a commit. GitHub shows who opened the pull request, so this is by eye.
- The branch rules ask for no approving review, because GitHub does not let the only maintainer approve their own pull request. The owner's merge is the review.
- An agent works through the owner's GitHub login, so the same login that opens a pull request can merge it or change the branch rules. That the owner merges is by eye.
- The branch rules do not ask a pull request to be up to date with `main`. Two pull requests that each pass alone can fail together once both are merged. The `Check` job on `main` shows it.
- gitleaks is downloaded by version and checksum in the workflow. Dependabot does not update it.
- The rule against a cast with `as` is checked only where the cast narrows a type unsafely.
- The checks for rules 18 and 23 match text, so they read no syntax. The council's review of pull request 19 found holes in each, and these are still open:
  - The screen-text check knows a list of attribute and property names. Words in an attribute it does not list, such as `heading="Profile"`, pass, and so do words in a ternary set to a `label` property.
  - The message check refuses plural keys such as `jobs_one` and `jobs_other`, which ARCHITECTURE §12.2 asks for. PROGRESS.md has it under Next.
  - The steady-tests check reads a test's options only when they are written in the call. Options kept in a variable pass.
  - The layout check refuses a string that is only `left` or `right`, such as a type `"left" | "right"`, because the app names start and end.
- axe calls an empty field whose middle a menu covers `emptyValue`, not `bgOverlap`, so the measured pass fails on it, though it passes other text a menu covers. The message box sits low enough that the person's menu leaves its middle clear.
- The design review runs at the waits for a screen. The helpers that read a stored run until it changes, such as `untilKind` and `untilEnded`, wait for data and review nothing. The next wait for a screen reviews the page.
- Rule 25's check matches text too. A named colour such as `red` or `bg-[red]` passes, and so do a number in a style object such as `width: 12`, which React reads as pixels, and a style value kept in a constant outside the `style` attribute, such as `"1px solid #fff"`.

## Exceptions

None. An exception needs the owner's yes. It is one line here with the rule, the reason and the date.

## Off, because ApplyCalm has no server

These rules of the `building-stack` skill do not apply. When the condition changes, the rule's checks are built before the feature.

- More than one replica: off, the app is one process on one computer.
- Roles, Ownership, Tenancy: off, one person uses one copy.
- Money: off, the app stores no amounts of real money.
- Real data on a server: off, the user's data stays on the user's computer.
- Replacing a system: off, nothing is replaced.
- One field, every language: decided in Phase 1 step 2, with the tailoring step.
