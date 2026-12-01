# Progress

## Now

Phase 1 step 1 has started. The owner chose on 2026-12-01 to start it while three Phase 0 items wait for the owner: a single sign-on on an employer site, the request that submits a real Greenhouse application, and Codex's cheapest model filling a real form (Next 1). Every other Phase 0 item has a written answer, listed in the [roadmap](./docs/ROADMAP.md) with its write-up under `spikes/`.

The owner merged pull request 16, the end-to-end spike, and pull request 17, the audit's ignore flag for `cross-spawn`, on 2026-12-01. A job scheduled for 19:00 UTC opens the pull request that moves `cross-spawn` to 7.1.x.

The owner chose on 2026-12-01:

- Base UI is the component set, as in T3 Code.
- The app that starts may add these packages: `react` and `react-dom` 19.3.1, `@types/react` 19.3.3, `@types/react-dom` 19.3.0, `vite` 8.4.0, `@vitejs/plugin-react` 6.3.0, `tailwindcss` and `@tailwindcss/vite` 4.3.5, `@base-ui/react` 1.9.0, `lucide-react` 1.82.0, `i18next` 27.2.10 and `react-i18next` 18.0.3. Each goes into `approved-dependencies.txt` in the commit that first uses it.
- The design's references are T3 Code, Linear, Huntr or Teal, and Arc or Dia ([DESIGN.md](./docs/DESIGN.md)).
- An agent in Claude Code follows `.agents/skills/pstack-unslop/SKILL.md`, because Claude Code on this machine lists no `pstack:unslop` skill.

In hand: the pull request from the branch `phase1-start`, with these choices in the specs, the tests in `checks/tests` on `node:test`, and the package spike reading Electron's version from `node_modules`. DESIGN.md step 1, the app that starts, is in hand on the branch `app-that-starts`. Its first commit is the lint rule against Bun in shipped code (rule 27).

## Next

1. Finish the other Phase 0 items that have no written answer yet, because the Phase 0 exit test needs one for each ([roadmap](./docs/ROADMAP.md)). Each of these needs the owner: a single sign-on on an employer site, the request that submits a real Greenhouse application, and Codex's cheapest model filling a real form.
2. In the Phase 1 design, answer each council finding under "Findings for Phase 1" in [spikes/electron-snapshot](./spikes/electron-snapshot/README.md). The answers go into ARCHITECTURE §4 in a pull request of their own, which the owner reads line by line. The owner chose this on 2026-11-30.
3. When Phase 1 packages the desktop app, give it the bundle ID `com.applycalm.desktop` and apply the findings in [spikes/electron-package](./spikes/electron-package/README.md).
4. Write `docs/decisions/0001-stack.md` from [ARCHITECTURE §11](./docs/ARCHITECTURE.md): one row per part with its checked version.
5. Phase 1 step 1 starts with the design ([DESIGN.md](./docs/DESIGN.md)), then the checks marked "with the first app code" in [CHECKS.md](./docs/CHECKS.md). The design also chooses the logo's colours, with the app's light and dark palette, as the owner chose on 2026-11-30.
6. When Phase 1 builds the lint rules for rule 18, make them catch the `node:test` forms of a skipped or focused test: `test.skip`, `test.only`, `{ skip: true }`, `{ only: true }` and `t.skip()`.
7. Add the OpenSSF Scorecard workflow once the repository has a release to score.
8. Remove `--ignore=GHSA-g3hv-75wg-m249` from the audit step in `.github/workflows/security.yml` once `electron-builder` depends on `minimatch` 11.0.1 or later.
9. When Phase 1 builds the Codex profile, apply the findings in [spikes/codex-lockdown](./spikes/codex-lockdown/README.md), and ask the owner how copied code such as T3's client lives in `packages/`, where rule 11 refuses its `as` casts.
10. Before Phase 2 adds Claude Code, settle a clash in the specs: [ARCHITECTURE §3.4](./docs/ARCHITECTURE.md) says ApplyCalm's server must carry no secret on Claude Code's command line, and §3.6 now gives the server a token.
11. When Phase 2 builds the Codex sign-in, start from T3 Code's managed Codex (`apps/server/src/provider/CodexChatGptAuth.ts` and `Drivers/CodexHomeLayout.ts` in [pingdotgg/t3code](https://github.com/pingdotgg/t3code)), and settle the open decision "Sign in with ChatGPT details" in the [roadmap](./docs/ROADMAP.md) with the owner: whether ApplyCalm qualifies, where the token is kept, which Codex home gets it, and the button's branding.
12. After 18:48 UTC on 2026-12-01, move `bun.lock` to `cross-spawn` 7.1.x in one commit. In a second commit, remove `--ignore=GHSA-ghv9-86vm-4v8m` from the audit step in `.github/workflows/security.yml` and its sentence in `docs/CHECKS.md`. `.github/` is a judge path, so the commit hook refuses the two changes in one commit. A job scheduled for 19:00 UTC opens that pull request.

## Questions

Each one waits for the owner.

1. Send the four Claude Code questions in [ARCHITECTURE §3.5](./docs/ARCHITECTURE.md) to Anthropic. The owner chose on 2026-11-30 to send them later. The answer is needed before Phase 2.
2. Register `applycalm.app` and `applycalm.dev` when the site exists. The owner reserves `applycalm` on npm now (2026-11-30).
3. How does a person with no AI account start? OpenCode's free models were the only free route ([roadmap](./docs/ROADMAP.md), open decisions). The answer is needed before Phase 3.

## Log

- 2026-12-01 Built the IPC half of the check for rule 26: under `apps/*/src/`, the linter refuses `ipcMain` outside `apps/desktop/src/main/ipc.ts`, the one file that registers handlers, each with a schema. `bun run lint` refused a planted file.
- 2026-12-01 Added `apps/desktop/tsconfig.json`, the desktop app's type-check settings. It keeps the root's strict options and adds the DOM, React's JSX and JSON imports. It is a judge path.
- 2026-12-01 Built the check for rule 27: three lint rules refuse a `bun` or `bun:` import, the `Bun` global and `globalThis.Bun` under `apps/*/src/` and `packages/*/src/`. `bun run lint` refused a planted file in `apps/desktop/src/`.
- 2026-12-01 The tests in `checks/tests` import `node:test` and `node:assert/strict` in place of `bun:test`, as the owner chose for every test file. All 35 pass under `bun test` and under Electron's Node with `electron --test`.
- 2026-12-01 `spikes/electron-package/build.ts` reads Electron's version from `node_modules`, as `spikes/electron-e2e/build.ts` does, and no longer names 44.11.5. It packaged and ran the spike with Electron 45.4.1.
- 2026-12-01 The owner chose to start Phase 1 step 1 while three Phase 0 items wait, chose Base UI as the component set, approved the packages for the app that starts, named T3 Code, Linear, Huntr or Teal, and Arc or Dia as the design's references, and had agents in Claude Code follow the repository's copy of `pstack-unslop`. ARCHITECTURE §11, the ROADMAP and DESIGN.md say so.
- 2026-12-01 Ran the end-to-end spike: one `node:test` file drove the packaged app through its DevTools port with `playwright-core`, 10 times out of 10 under Electron's Node, Bun and Node, and the app never came to the front. The owner chose Electron's Node for end-to-end tests, and chose that release builds accept `--remote-debugging-port`, as T3 Code's do. ENGINEERING, ARCHITECTURE and the ROADMAP say so. The oldest log line moved to `docs/log/2026-11.md`. See [spikes/electron-e2e](./spikes/electron-e2e/README.md).
- 2026-12-01 The audit step ignores GHSA-ghv9-86vm-4v8m, a critical advisory in `cross-spawn` 7.0.6 published that day, until `bun.lock` moves to 7.1.x, as the owner chose. The fix is too new for `bunfig.toml`'s three-day release age until 18:48 UTC. The oldest log line moved to `docs/log/2026-11.md`.
- 2026-12-01 Read OpenAI's terms for Codex into ARCHITECTURE §3.5, and ran one round trip with a real model from the owner's `~/.codex` on the owner's ChatGPT plan, with `spikes/codex-lockdown/real-run.ts`. OpenAI's backend accepted ApplyCalm's prompt and the turn completed. The owner chose both Codex sign-ins, as T3 Code offers them, and a training notice before the first run. The README, PRD, SECURITY and ROADMAP say so. The oldest log line moved to `docs/log/2026-11.md`.
- 2026-12-01 The Codex probe's stand-in home now carries three keys from the owner's own `config.toml`, set to on. With `[tools.update_plan] enabled = true`, the locked thread offered Codex's plan tool, so the lockdown now switches it off on each thread. `control`, `locked`, `own-home` and `cancel` ran again on the scripted model, and the rest matched the earlier runs. The oldest log line moved to `docs/log/2026-11.md`.
- 2026-12-01 Rebased pull request 12 on `main`. Dependabot moved the other two spikes to Electron 45.4.1 before pull request 9 was merged, and the merged `bun.lock` had no entry for the storage spike's Electron 44.11.5, so the install step failed on `main`. `bun.lock` now has that entry. The oldest log line moved to `docs/log/2026-11.md`.
- 2026-11-30 Rebuilt the Codex spike on T3 Code's client for `codex app-server`, with Codex 0.172.0 and a scripted model. From the person's own `~/.codex`, every built-in tool was refused and the user's setup stayed out except their global `AGENTS.md`, which the owner accepted. A cancel stopped a held call, and a tool timeout set on the thread let a question wait. The specs now say Codex runs through its app server and ApplyCalm's tools are served over loopback HTTP with a token per run. See [spikes/codex-lockdown](./spikes/codex-lockdown/README.md).
- 2026-11-30 Turned six style rules of the linter off for `spikes/codex-lockdown/codex-app-server/`, the copy of T3 Code's Codex client, as the owner approved, so the copy stays as T3 Code wrote it.
- 2026-11-30 Probed Codex 0.172.0 through `codex-acp` 2.12.1 against a scripted model. With its own Codex home, a model catalog file and `CODEX_CONFIG`, Codex refused every built-in tool, but `codex-acp` gives no setting per thread and cut a held MCP call off at 300 seconds. The owner chose to drive Codex through `codex app-server` as T3 Code does, from the person's own `~/.codex`, and had rule 2 say to read T3 Code's source first. See [spikes/codex-lockdown](./spikes/codex-lockdown/README.md).
- 2026-11-30 The owner dropped OpenCode and chose Codex as the first harness. The specs no longer offer a free start, which only OpenCode gave, and list it as an open decision. Closed pull requests 10 and 11, which held only OpenCode free-model work, as the owner chose.
- 2026-11-30 Ran the storage spike: one `node:test` file through Effect SQL passed all 6 tests on Electron 44's Node and in its main process. Under `bun test` the driver could not open a database on macOS, because it asks for extension loading. Added `@effect/sql-sqlite-node` 4.1.6, as the owner approved. The owner chose `node:test` for every test file, `electron --test` for integration tests, and storage tests on Electron's Node only. See [spikes/storage-sqlite](./spikes/storage-sqlite/README.md).
- 2026-11-30 Ran the Electron package spike: Bun installed, bundled and packaged an unsigned macOS app with `electron-builder` 26.18.0, which the owner approved, and no step needed Node. The owner chose `com.applycalm.desktop` as the desktop app's bundle ID, and chose that the audit check ignores one `minimatch` advisory that `electron-builder` brings in. As CodeRabbit asked, the README no longer says `LSUIElement` stops the app becoming active, or that an unsigned build cannot open. See [spikes/electron-package](./spikes/electron-package/README.md).
- 2026-11-30 The owner chose that a window opened while testing may show but must never take the keyboard focus or make its app the active one. Rule 1 says so, and the Electron spike shows its window without the focus.
- 2026-11-30 The owner chose the Folded Folio logo, with its colours left to the Phase 1 design. It is in `assets/brand/` and replaces the draft in pull request 5. The oldest log line moved to `docs/log/2026-11.md`.
- 2026-11-30 Found why a paused cross-site iframe never loaded through Electron's debugger: a resume sent in the same turn as the attach event is lost, and one sent a turn later works. The relay sends each command a turn later and keeps the pause on, so child frames start after Playwright's setup. `pause-probe.ts` reproduces it without Playwright.
- 2026-11-30 Rule 1 in `AGENTS.md` says a window opened while testing must never appear on the screen or take the keyboard focus, as the owner asked after the Electron spike took it. The spike now keeps its window hidden, and out of the Dock after its first quarter second.
- 2026-11-30 The owner chose: the council's findings for Phase 1 do not block pull request 4, they become requirements in the Phase 1 design, and the council reviews every pull request that changes code from Phase 1.
- 2026-11-30 Ran the trial council review on pull request 4. The Electron snapshot spike now refuses a round count of 0, never prints a previous run's result, and fails on a duplicate submission. Its README corrects what the spike proved and lists the council's findings for Phase 1.
- 2026-11-30 Each round of the Electron snapshot spike reads only the records it sent, and the run exits with 1 when closing Playwright fails, as CodeRabbit asked on pull request 4.
- 2026-11-30 The owner chose `WebContentsView` for embedded tabs, after the Electron snapshot spike.
- 2026-11-30 Ran the Electron snapshot spike: Playwright, in Electron's main process, took an accessibility snapshot of an embedded `WebContentsView` tab through a relay that opens no port and acted on it, in 20 rounds out of 20, with a cross-site iframe and a file upload. Added `electron` 44.11.5 and `playwright-core` 1.65.1, and pinned `@types/node` 26.6.11, as the owner approved. See [spikes/electron-snapshot](./spikes/electron-snapshot/README.md).
- 2026-11-30 `AGENTS.md` says what an agent without a question tool does with a decision, as the owner chose after CodeRabbit's review.
- 2026-11-30 The copied `unslop` skill notes, at its two steps that run a script, that the script is missing and what to do instead, as the owner chose after CodeRabbit's review.
- 2026-11-30 Rule 10 in `AGENTS.md` names the formatter exception for the copied skills, as the owner asked.
- 2026-11-30 Copied `humanizer`, pstack's `unslop` and Damir Sokolovsky's `unslop` into `.agents/skills`, for Codex and Gemini CLI. `ui-ux-pro-max` was left out, because it runs on Python.
