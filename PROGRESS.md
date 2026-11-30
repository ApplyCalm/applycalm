# Progress

## Now

The project is in Phase 0 of the [roadmap](./docs/ROADMAP.md). Phase 0 is a set of small throwaway tests of the assumptions the design rests on.

The task in hand is the Effect spike in `spikes/effect-harness`: drive OpenCode through ACP from an Effect service, give it one tool built with Effect's `McpServer`, then pause and cancel a run. The owner approved `effect` and `@effect/platform-node`, and chose the run config with `codemode: false` for the MCP server. The spike runs under Bun and Node. The next action is a six-minute pause run, then the write-up in its README.

The repository setup is done. Pull request 1 records the branch rules and the CodeRabbit install, and it waits for the owner's merge.

## Next

1. Run the real-model check with `bun run real-model.ts` in `spikes/opencode-lockdown`. OpenCode's free models refused on 2026-11-30 with a retry time of about 21 hours, so try after 04:00 on 1 December, local time. With LM Studio open it can run sooner, with `bun run real-model.ts lmstudio/qwen/qwen3-30b-a3b-2507`.
2. Drive OpenCode from an Effect service. Start a session, give it one ApplyCalm tool built with Effect's `McpServer`, then pause and cancel a run. Use the lockdown probe's scripted model, so the test needs no real AI. This answers two open decisions: the MCP server library, and whether the ACP client works as an Effect service.
3. Take an accessibility snapshot of a page in an embedded Electron tab, and act on it.
4. Write `docs/decisions/0001-stack.md` from [ARCHITECTURE §11](./docs/ARCHITECTURE.md): one row per part with its checked version.
5. Phase 1 step 1 starts with the design ([DESIGN.md](./docs/DESIGN.md)), then the checks marked "with the first app code" in [CHECKS.md](./docs/CHECKS.md).
6. Add the OpenSSF Scorecard workflow once the repository has a release to score.

## Questions

Each one waits for the owner.

1. The repository is public and has no licence file, so nobody may reuse the code yet. The README says "MIT (planned)". Add the MIT licence now, and under which copyright name? It blocks outside contributions.
2. `SECURITY.md` promises a first answer to a private report within seven days. Keep that number or change it.
3. Copy the writing and design skills into `.agents/skills`, so Codex and Gemini read the same rules as Claude Code? It downloads them, so it needs a yes. `pstack:unslop` was missing from the skill list of the session that wrote this, and its rules were read from the plugin's file on disk.
4. Send the four Claude Code questions in [ARCHITECTURE §3.5](./docs/ARCHITECTURE.md) to Anthropic. The answer is needed before Phase 2.
5. Register `applycalm.app` and `applycalm.dev`, and reserve `applycalm` on npm.

## Log

- 2026-11-30 The owner decided that the OpenCode profile declares ApplyCalm's MCP server in the run's config with `codemode: false`.
- 2026-11-30 The owner installed CodeRabbit. Its first review, on pull request 1, read `.coderabbit.yaml` and found nothing to change.
- 2026-11-30 Switched on the branch rules on `main` and saw them refuse a direct push.
- 2026-11-30 Gave Dependabot a seven-day wait after a release, which the workflow check asked for on its first run.
- 2026-11-30 Took the rules that fit from the `building-stack` skill into `AGENTS.md`, `docs/CHECKS.md` and `docs/DESIGN.md`. Light, dark and follow-the-system moved to the first screen. Tests run the real code.
- 2026-11-30 Added three workflows, Dependabot and the CodeRabbit config. Created `ApplyCalm/applycalm` as a public repository.
- 2026-11-30 Added the repository rules in `checks/` and the two commit hooks.
- 2026-11-30 Added the root workspace with the formatter, the linter and the type check. Moved the lockdown spike's two Python helpers to TypeScript.
- 2026-11-30 Ran the OpenCode lockdown probe. OpenCode 2.4.3 passes all four required items. See [spikes/opencode-lockdown](./spikes/opencode-lockdown/README.md).
- 2026-11-30 Chose the name ApplyCalm and registered `applycalm.com`.
