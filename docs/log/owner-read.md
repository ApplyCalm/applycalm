# What the owner reads

The changes the owner reads line by line (rule 28), by pull request or branch. They moved here from [PROGRESS.md](../../PROGRESS.md) on 2026-12-04, to keep it under 32 KB.

- 60 to 66, 69 and 73.
- 74: the fit prompt.
- 79 and 83: the tools.
- 81, 83, 87 and 89: the prompts. 89: the Codex client.
- 92: the tab session and the navigate words. 93: the tab session.
- 94: the request and turn gate. 96: the tool and the prompt.
- 100 and 101: the tab's waits and their words.
- 106: the frame wait and its start in `tab.ts`. 107: the detach. 108: the guard.
- 82: the watch of who drives the tab (ARCHITECTURE §4.3). 110: the frame watch.
- 111: `posts.ts`, `tab.ts`, `actTab`, `inRead` and the `PAGE_POSTED` words.
- 112: the act end checks, the reader's end, the turn gate, `leaveWork`, `tab.ts`, the `personDrives` words and the migrations check.
- `guard-posts`: Hand back in `job-ipc.ts`, `presses.ts`, `owner.ts`, `tab.ts`, `navigate.ts`, `actTab` and the `PAGE_POSTED` words.
- `refused-forms`: `owner.ts`, `job-fill.ts`, `act.ts`, the guard's keys, the act and read words, and `frames.ts`.
- `held-forms`: `held.ts`, `tab.ts`, `held-lines.ts`, `heldFor` and the drops.
- `held-no-answer`: `held.ts` and `held-lines.ts`.
- `remove-codex-version-pin`: `probe.ts` and `harness.ts` (removed exact Codex version lock, owner decision 2026-12-06).
- `t3-provider-parity`: `session.ts` and `harness.ts`, where `turn/start` now carries the reasoning effort and speed the person chose, and a locked run drops what its model does not list and `ultra`.
- `t3-provider-parity` accounts: `import-harness.ts`, where a run of a Codex account starts Codex with `CODEX_HOME` set to that account's home, so the lockdown reads the account's config and skills; `codex-accounts.ts`, which makes each home in the data folder with mode 0700 and deletes it with its sign-in on Remove; and `runProviderStore`, which pairs the confirmed provider with the account runs use.
- `t3-provider-parity` picks: `import-harness.ts` and `job-run.ts`, where a turn starts Codex in the home of the account picked for its application, or the person's own home, in place of Settings' account; its helpers use that account too. A provider confirmed after an ask is kept for the account of the turn that asked (`run-agent.ts`), and `pickJobAgent` refuses an account Settings does not list.
- `import-current-role`: the `startDate` and `endDate` descriptions of `ac_profile_import_propose` in `import.ts`, and Claude's choices for placing an entry in ARCHITECTURE §7.
- `catalog-time-limit`: `writeCatalog` in `session.ts`, which stops `codex debug models --bundled` when the run stops, and fails the run after 15 s.
- `bar-takes-tab`: `byPerson` in `browser.ts` and `takeControl` in `job-run.ts`, where a move from the browser bar gives the person the agent's tab and ends the fill turn, unless the tab is theirs already (ARCHITECTURE §4.3).
- `tailor-bullets`: `tailor.ts`, where `ac_resume_propose_diff` takes `add_bullet` and `remove_bullet` and its description names them, and step 2 of the tailoring turn's task in `job-task.ts`. The CV engine's checks of the two are in `patches.ts`.
- `search-turn`: in `lockdown.ts`, `searchSettings` and `searchThreadStart`, a locked thread with `web_search` live, `features.standalone_web_search` on, `include_environment_context` off, the person's `tools.web_search` cleared and no `applycalm` server, with `sharedSettings` and `lockedStart` holding what it shares with the locked thread. In `session.ts`, `searchThread` and `startSearchCodex` start it, and `runTurn` tells the run each address a web search lists. ARCHITECTURE §3.3 "The search turn" and §5.2 say the rule and the gap the owner accepted on 2026-12-08.
- `job-from-words`: `SEARCH_PROMPT`, `SEARCH_COMPACT_PROMPT` and `searchTurn` in `job-task.ts`, the words a search turn's agent is given, with the person's typed words as its only data. `runCodexSearch` in `codex/harness.ts`, which starts the search thread of `search-turn` and never the person's own setup. `begin` in `job-run.ts`, where a search turn takes no own-setup mark, and `turnWork` in `job-tools.ts`, which gives it no tool server. `answeredPage` in `job-search.ts`, the rule that makes the turn's last words the application's link.
- `no-site-block`: the whole of the guard's layer 5 leaves. In `packages/browser-engine/src`: `guard/restricted.ts` is deleted, `guard/act.ts` and `guard/navigate.ts` lose the `restricted_site` refusal, `snapshot.ts` reads every frame and Playwright no longer leaves a page, `navigate.ts` stops no redirect, and `relay.ts`, `child-tabs.ts` and `tab.ts` attach and carry every child tab. In `packages/harness-bridge/src/tools`: the words of the three `ac_browser_*` tools and of `ac_route_propose`, which keeps a route on any site, and step 3 of the job turn's task in `job-task.ts`. In the app: `job-start.ts`, `job-next.ts`, `save-tab-job.ts` and `posting-request.ts`, whose daily request now goes to LinkedIn and Indeed too. With the layer gone, the job turn's words and the person's answer on the site card are what keep the agent from a form on a job board: `ac_route_propose` keeps a board's page as the employer's site, and a yes on its card lets the agent type there. The owner chose that on 2026-12-08, after the council.
- `relay-scheme`: `paramsToTab` in `scheme.ts`, the rule by which the relay sends on empty the colour scheme Playwright tells each page, frame and opened tab, and the bullet "The page's colour scheme" in ARCHITECTURE §4.5.
- `tab-look`: `look.ts`, which holds a tab's debugger for the look the person chose while no reader is connected, lets the relay have it and takes it back. The relay's adapter in `relay.ts`, whose attach, detach and send now go through `look.ts`, so the page's own session is sent the tab's look and a frame's session none. The third parameter of `paramsToTab`. The line in `adopt` in `tab.ts` that gives an opened tab its opener's look. The bullet "One debugger, two holders" in ARCHITECTURE §4.5.
