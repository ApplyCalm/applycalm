@README.md

## Start here

Read `PROGRESS.md`. Its part "Now" names the task in hand and the next action.

Read `docs/DEVELOPERS.md` when your task touches how the harnesses connect, the command line tool, going back to an older build, the photo decoder or the phone build.

## When the conversation gets long or noisy

Move to a fresh thread at the next natural break when long logs, repeated review updates or several changes of direction make the current task hard to find, when the thread was summarized and details from before it are missing, or when the conversation nears its context limit. You don't need to ask the owner first. A natural break is a merged pull request, a finished step or a wait for CI or a review. When the thread has grown so long that you start to forget decisions, results or what the owner asked for, finish the step in hand and move. Don't wait for a merge. Tell the owner in one or two sentences why you moved. The owner chose this on 2026-12-20 and repeated it on 2026-12-23.

To move, whether you decide to or the owner asks, update `PROGRESS.md` and start the new thread in the same checkout. Pass along the goal, decisions, branch and pull request, verified results, pending commands and next action. Confirm the new thread has started, link it for the owner and continue the work there only.

## Before you ask the owner

**Every question must say what you recommend and why it fits ApplyCalm right now.** Check the relevant code, the owner's decisions and the current phase before you ask. Name the specific fact that supports your choice and the main trade-off for the owner.

Put the recommendation and reason in the question itself. When offering choices, put your recommendation first and label it **Recommended**. A preselected option or an explanation in a separate update is insufficient. For a free-text question, give your proposed answer. For approval, explain why you recommend the action and what it will change.

Before sending, check each question separately, including follow-ups and questions asked together. Can the owner see the recommended choice, the reason and the trade-off without reading earlier messages? If anything is missing, rewrite the question first.

Ask every decision with your question tool (`AskUserQuestion` in Claude Code). Never leave a decision only in a reply or in `PROGRESS.md`. A sub-agent without a question tool hands the decision, recommendation and reason back to the agent that started it. A top-level agent without one stops that task, writes the question with its recommendation and reason under Questions in `PROGRESS.md` and ends its reply with it.

## Words

- The owner is the person who decides what the product must do.
- A check is a command that fails when a rule of this file is broken. `docs/CHECKS.md` lists every check, what it refuses and whether it is built.
- The guard is the action guard, a part of the product ([ARCHITECTURE §4](./docs/ARCHITECTURE.md)). Never call a check a guard.

## Commands

| Command                      | What it does                                                                                                                             |
| :--------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| `bun install`                | Installs the packages and points git at the hooks in `.githooks/`                                                                        |
| `bun run check`              | Runs every check: format, lint, types, all tests and repository rules. CI runs it on every pull request                                  |
| `bun run check:changed`      | The same quick checks, and only the tests linked to what changed. The commit hook runs it                                                |
| `bun run fmt`                | Formats every file. Run it before `bun run check`                                                                                        |
| `bun run test`               | Runs the unit tests alone                                                                                                                |
| `bun run test:speed`         | Runs the guard unit and speed tests directly                                                                                             |
| `bun run typecheck:spikes`   | Typechecks the archived Phase 0 spikes under `spikes/`                                                                                   |
| `bun run desktop:build`      | Builds the desktop app into `apps/desktop/dist/pack`. `--mac`, `--win` or `--linux` makes that system's installers                       |
| `bun run desktop:dev`        | Runs the desktop app for development: the page with hot reload, and the main process restarted on change                                 |
| `bun run desktop:e2e`        | Builds a test copy of the desktop app and runs its functional end-to-end tests on Electron's Node in the background                      |
| `bun run desktop:e2e:visual` | Builds a test copy of the desktop app and runs the `apps/desktop/tests/e2e/measured.e2e.ts` visual regression pass                       |
| `bun run release:check`      | Packs the installers of all three systems on this Mac, starts the Mac and Linux ones and runs the guard release suite. Publishes nothing |

**Run it here, not on GitHub's machines.** The Mac tests run on this Mac, and what needs Linux runs in a Docker container on it. Before a release, `bun run release:check` packs and starts the installers and runs the guard release suite, all here. GitHub still runs the quick jobs of the [merge gates](./docs/ENGINEERING.md#6-merge-gates) on Linux. Go on with other work while they run, and never wait for a Mac there. The owner ordered this on 2026-12-28, after GitHub gave no Mac for hours.

Work on a branch and open a pull request. The branch rules on `main` refuse a direct push, a force push and a pull request with a failing check. Merge by rebase so every commit keeps its message.

## Finish one feature before starting another

1. Before starting a feature, fetch `origin/main` and check open pull requests. Fix failures, resolve conflicts and finish active reviews before branching off stale code. When a pull request is green and waiting only for the owner to merge it, non-overlapping feature work may proceed on a separate branch from `origin/main`.
2. Once the [merge gates](./docs/ENGINEERING.md#6-merge-gates) pass, merge an ordinary pull request yourself. When it changes anything listed in rule 31 or under guard-related changes in [ENGINEERING §4.5](./docs/ENGINEERING.md), such as a playbook's `allowed_buttons` or the CI configuration, tell the owner it is ready, what you verified and what to read, then stop. The owner merges those. The owner chose this split on 2026-12-22. Until every phase of the [roadmap](./docs/ROADMAP.md) is built, the agent merges them too, once gates 1 to 7 pass, and lists each one for the owner to read at the end. The owner chose this exception the same day and confirmed it on 2026-12-26.
3. Verify that each merged pull request works on updated `origin/main` and record anything dropped if the owner closed it without merging.
4. Report work on a branch, work waiting for merge and work verified on `main` separately. Count only the last group as delivered. Say which build you tested and what remains unverified.

The commit hooks run `bun run check:changed` and the commit rules. Never skip a hook with `--no-verify`. CI runs every check and every unit test on each pull request, so a skipped hook only moves the failure.

## Clean up after every task

This holds for you and for every sub-agent you start. The agent that started the work owns the clean-up, even when a task fails or a sub-agent stops early.

- **Write down what is temporary.** Note every worktree, build, script and test folder that you or a sub-agent creates. Use the shared checkout for read-only reviews, including the council.
- **At each hand-back,** a sub-agent deletes its test builds, end-to-end output, phone builds, logs and temporary folders. It keeps only review evidence and what the next step needs, and names what is left with its size. Put this rule in every sub-agent's brief.
- **In the step that merges or drops a branch,** remove its worktree, its local branch and its backups, but never a `kept/…` branch, and what the work left in the shared `dist` folders. Do this before the next task.
- **When a worktree has to wait,** delete its builds and `node_modules`. `bun install` brings the packages back.
- **Look before you remove.** Check a worktree's path and owner, active threads and programs, and its staged, unstaged, untracked and ignored files. Leave an active, locked or uncertain checkout alone. Keep commits that no other branch holds. Ask the owner before you remove unsaved work, and save it first on a local branch named `kept/…`. Never delete the owner's work, and stop only programs you started.
- **Remove a worktree with `git worktree remove <path>`.** Never use force or delete its folder by hand. Check the result with `git worktree list`.
- **Report the space.** Every progress report names the free disk space, what you removed, and what remains with the reason.

## Rules

Each rule ends with the check that enforces it, or with "by eye". Before each commit, read your diff against every by-eye rule.

### How to work

**Any site comes first.** ApplyCalm must fill the form of any website that has a job, in one general way with the agent's help. Never tie an ability to a system it knows: a playbook is a hint. Leave the open items under Next in `PROGRESS.md` until this works on real forms. Take one only when it blocks that or risks an unwanted submission, data loss or a privacy leak. The owner chose this on 2026-12-22.

**Test only what changed.** Run the tests of what you touched or added and of any other system linked with it, never the whole app for one change. That is the changed unit tests, the end-to-end file of the new behaviour, and another one only when you can name the line of yours it could break: one to three files as a rule. Commit and hand over first, so that reviews start while the end-to-end tests run. The `Verified:` line names only what had run by then, and the pull request names the rest. The same goes for every sub-agent, so write it in its brief. GitHub runs every unit test once for each pull request. The owner ordered this on 2026-12-27.

**Keep the owner informed.** Before long work, say in a sentence or two what you plan to do. Then write a short line only when a major part begins, the plan changes or something slow starts. The owner chose this on 2026-12-22.

1. **Stay inside this folder, and out of the owner's way.** Never stop, remove or change a process, a file or a service this project did not create. Never install a program globally. When a port is taken, take another. The owner types on this machine while you test, so a window you open may show but must never take the keyboard focus or make its app the active one. Create an Electron window with `show: false` and show it with `showInactive()`, and on macOS call `app.setActivationPolicy("accessory")` before the app is ready. By eye.
2. **Read the code before you change it, and before you say what it does.** A note, a doc or your memory may be out of date. When a doc and the code disagree and you cannot tell which is wrong, stop and ask the owner. Before you build or test anything T3 Code already does, such as driving a harness, read how T3 Code's source does it ([pingdotgg/t3code](https://github.com/pingdotgg/t3code)) and start from that. Never work out a harness's settings by trial runs. By eye.
3. **Only the owner changes what the product must do.** The specs in `docs/` say what it must do. When a spec cannot be built as written, stop that task and ask. By eye.
4. **Keep `PROGRESS.md` current.** Write the task under Now before you start it. Update Now after each step. Add one dated line under Log in the commit that finishes a piece of work. Checked by `bun run check` and the commit hook.
5. **Three tries, then ask.** When the same check is still red after three fixes, stop that task. Write under Questions in `PROGRESS.md` what the check says and what you tried, and ask the owner. Never change a test's expected value to match what the code does. By eye.
6. **Do only what the task says, and do not let reviews cause scope creep.** Add no option, setting, layer or wrapper that nothing uses yet. Do not reformat, rename or tidy code the task does not need. When a council or CodeRabbit review raises pre-existing issues, unrelated cleanups or extra features outside the task's diff, do not expand the pull request to cover them. Dismiss them in one line on the pull request, and put anything worth doing later in `PROGRESS.md` under Next. By eye.
7. **Commit finished work only.** Leave no TODO, no stub that returns a placeholder, no commented-out code and no test without an assertion. Checked by the linter for TODO markers. The rest is by eye.
8. **Use made-up data only.** No real CV, real application, real person's details or real credential goes into the repository, a test, a fixture or a screenshot. By eye.

### Code

9. **Write TypeScript only.** No hand-written JavaScript, Python or shell file. A git hook holds one line that calls a TypeScript file. Checked by `bun run check`.
10. **Format with the formatter.** Run `bun run fmt`. Never put a file on the formatter's ignore list to let it through. The copied skills in `.agents/skills/` are the one exception, approved by the owner ([CHECKS](./docs/CHECKS.md)). Checked by `bun run check`.
11. **Keep the strict settings.** Never write `any`, a cast with `as`, `!` after a value, `@ts-ignore` or `@ts-expect-error`. Parse a value from outside with a schema. Await every promise. Keep a function under 60 lines, a file under 400 lines, a function's parameters to 4 and nesting to 3 levels. Checked by the linter and the compiler.
12. **Ask before you add a dependency.** State the reason and wait for the owner's yes. Then pin the exact version and add the package to `approved-dependencies.txt`. Take a package's usage from its current docs, never from memory. An upgrade is its own commit. Checked by `bun run check`.
13. **Write a comment only to say why.** Keep it to three lines. When a workaround needs a paragraph to defend it, fix the code. By eye.
14. **Never hide a failure.** No empty catch, no catch that only logs and carries on, no default value in place of a failed result. Handle an error where something useful can be done with it, and let it rise everywhere else. By eye.
15. **Keep secrets out of the repository.** No key, password or token in a file. Never run code built from text at run time. Never build a command or a query by joining strings. Checked in CI by gitleaks, CodeQL and GitHub's push protection.

### Tests and checks

16. **Write the test first.** Run it and see it fail for the expected reason before you write the code. A bug fix starts with a test that reproduces the bug ([ENGINEERING §3](./docs/ENGINEERING.md)). The jobs of `.github/workflows/tests-first.yml` check it as far as `docs/CHECKS.md` says. The rest is by eye.
17. **Put a test where its code is.** Each package keeps its tests in its own tests folder. The test of `<package>/<path>.ts` is `<package>/tests/<path>.test.ts`. By eye.
18. **Make a test give the same answer every time.** Never skip a test, run one alone, retry one or wait a fixed time. Checked by `bun run check` in the tests of `apps/` and `packages/`.
19. **Test the real code.** Never replace a module of this project in a test. Run real SQLite and real files in a temporary folder. Only the harness and the clock get a stand-in, and each has one. The relay's own unit tests also script the tab's debugger, as the owner allowed on 2026-12-02. By eye.
20. **Never weaken a check or a test to make a change pass.** When a test is wrong, say so and stop. A commit that changes a path listed in `checks/judge-paths.txt` changes no other code. A new entry in `checks/skip-list.txt`, a rule turned off or a check removed needs the owner's yes. Checked by the commit hook and in CI.
21. **Run what you changed.** Tests alone do not show that a feature works. Start the product and use the changed part the way a person would. End the message of every commit that changes code with one line. Write `Verified: <what you ran and what you saw>`, or `Verified: none, <reason>` when nothing could be run. Never name something you did not run. Checked by the commit hook and in CI.
22. **Turn a miss into a check.** When a mistake got past a green check, fix it with a failing test first. When the same kind of mistake happens twice, add a check for it in a commit of its own. By eye.

### The product

`docs/CHECKS.md` lists the check each of these rules has.

**ApplyCalm works without our server.** The code here is public. The phone connects to the computer directly, on the same network, or through Tailscale when the person sets it up. ApplyCalm's own server is private code in a repository of its own, and a person can choose it in place of that set-up. Never make a feature that works without it need it. Never make a build, a test or CI need it or its repository. Send it nothing before the person turned it on. Keep the direct way and Tailscale working beside it. Only its API contract is public. Its code, keys and addresses stay out of this repository. It is built with Effect, asks for no account and never uses Clerk. The owner chose this on 2026-12-31. By eye.

23. **Take every word a person reads from a message file.** No interface text in code. Build no key from strings. Use start and end in layout, never left and right ([ARCHITECTURE §12](./docs/ARCHITECTURE.md)).
24. **Offer light, dark and follow-the-system from the first screen.** The control shows the current choice and offers all three by name. Every colour has a light value and a dark value.
25. **Build screens from tokens and shared components.** No raw colour or pixel value in a screen. No platform control where a shared component exists. One icon set. Follow `docs/DESIGN.md` before you build or change a screen.
26. **Start every entry point with its check.** Every Electron IPC handler and every `ac_` MCP tool parses its input with a schema before it uses it. The harness and the page are untrusted callers.
27. **Never call Bun in shipped code.** No `bun:` import and no `Bun.` call in code that ships in the app ([ENGINEERING §1.2](./docs/ENGINEERING.md)).
28. **Never change the guard as a side effect.** A change to the action guard, the MCP tool definitions or the harness lockdown is its own task, and the owner reads it line by line.
29. **Build what T3 Code has, wherever it serves job applications.** `docs/T3_FEATURES.md` gives every T3 Code feature a phase. Leave one out when it is specific to code or breaks a safety rule or a principle of the README, and say which in its row. Before building a harness feature, read how T3 Code's source does it. By eye.
30. **Test every screen as a designer would.** Wait in an end-to-end test with `shown(locator)`, which reviews the app's page for layout, contrast, border, alignment, spacing and corner flaws, and run `bun run desktop:e2e:visual` when visual baselines change. Read the pictures of every screen you changed against `docs/DESIGN.md`, and name in the hand-off each flaw you found and what you fixed. Before the owner sees a new or changed screen, have a fresh reviewer who did not build it compare the pictures with `docs/DESIGN.md` and T3 Code's source, fix the flaws once, and say what is still weak. The owner chose this on 2026-12-22. That reviewer also walks the screen as a person who has never seen it, on the desktop and the phone where both have it. They look for a text that names a step with no button for it, a failure with no way to try again, work that shows no sign, a wait with no count or mark, a choice asked for twice, and an end that leads nowhere. Fix what leaves the person stuck before the owner sees it, as the owner asked on 2026-12-27. Checked by the design review in the e2e tests and by the linter (`eslint/no-restricted-properties`). The reading is by eye.

### Before a merge

31. **Run the council on every pull request.** Three reviewers from three vendors run the bug brief and the security brief of [ENGINEERING §4](./docs/ENGINEERING.md) blind and read-only. They are Claude, **GPT 6.3 Astra** through Codex, never Sol, as the owner said on 2026-12-27, and Gemini Neon through Antigravity, each at high effort. Every other council uses the same three. A pull request is security-sensitive, and the owner reads it, when it changes the action guard (`packages/browser-engine/src/guard/`, `packages/browser-engine/src/act.ts`), MCP tool definitions (`packages/harness-bridge/src/tools/`), harness lockdown (`packages/harness-bridge/src/codex/lockdown.ts`, `packages/harness-bridge/src/codex/session.ts`), Electron security or preload code (`apps/desktop/src/main/main.ts`, `apps/desktop/src/preload/`), storage migrations (`packages/core/src/migrations/`), or checks (`checks/`). Run at most two rounds per pull request, one on the finished change and one on the fixes. Confirm and fix P0/P1 bugs or security findings with a failing test, and record lower-priority ideas under Next in `PROGRESS.md`. After the second round, only a confirmed serious bug reopens the change (the owner's choice on 2026-12-22). Small, docs and test changes go to the council too, as the owner chose on 2026-12-25. When Codex or Antigravity fails, run the same brief through OpenCode. When CodeRabbit hits its review limit, do not wait for it. By eye.

32. **Show user-facing changes in the pull request description.** Follow the [pull request template](./.github/pull_request_template.md). Lead with what changed for the person using the app. By eye.

    - For user-facing UI changes, capture the actual app with made-up data only (rule 8). Include one main English screenshot (Before and After when updating an existing screen), and add an Arabic screenshot whenever layout, direction or RTL styling changes. Give each image a caption and descriptive alt text, and embed it so it loads inside GitHub.
    - For backend, check, build, performance or other non-visual pull requests, state in one sentence that nothing visible changed and skip screenshot shoots.

### When you hand off

Say what you ran and what you saw. Say what you did not run. Say which pull requests the council reviewed and what it found. Name every change the owner should read: a change to the guard, to a tool definition, to the lockdown, to an Electron security setting, to where personal data is stored, to a check, or a new dependency. When there is none, say so.

## Skills

Claude Code uses the copies installed on the machine, except `pstack:unslop`, which it cannot call: read `.agents/skills/pstack-unslop/SKILL.md` instead. Codex and Gemini CLI read copies in `.agents/skills/`, where `pstack:unslop` is named `pstack-unslop`, `unslop:unslop` is `unslop` and `humanizer` keeps its name. `ui-ux-pro-max` has no copy, because it runs on Python. `.agents/skills/README.md` lists each source, version and licence.

### Always on

Use both skills on every piece of text you write: docs, specs, message files, code comments, commit messages, pull request text and replies to the owner.

| Skill           | What it does                                                                      |
| :-------------- | :-------------------------------------------------------------------------------- |
| `pstack:unslop` | A numbered list of rules against AI writing patterns. Every sentence follows them |
| `humanizer`     | Rewrites text that reads as AI-written, without changing what it says             |

"Harness" is this project's word for the AI program ApplyCalm starts, such as Codex or Claude Code. Keep the word, even though `pstack:unslop` rule 26 lists it as a metaphor.

### When the work involves design

Use these when you design, build or review a screen, a component, a layout, colours, type or motion.

| Skill                         | What it does                                                                                                           |
| :---------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| `unslop:unslop`               | Gives a screen a direction of its own and removes the patterns that make a UI look AI-made                             |
| `ui-ux-pro-max:ui-ux-pro-max` | Looks up palettes, font pairings, UX rules and right-to-left fit. Search with `--rtl`, because the app supports Arabic |

### Rules for all skills

- If your tools do not list one of these skills, tell the owner. Do not guess its rules.
- Never run a skill's script that downloads a program or writes outside this folder without the owner's yes.
- Never install a skill without the owner's yes.
