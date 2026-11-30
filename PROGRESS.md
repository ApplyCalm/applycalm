# Progress

## Now

The project is in Phase 0 of the [roadmap](./docs/ROADMAP.md). Phase 0 is a set of small throwaway tests of the assumptions the design rests on.

The Effect spike is done. Its write-up is [spikes/effect-harness](./spikes/effect-harness/README.md): the ACP client works as an Effect service, a tool built with Effect's `McpServer` works with OpenCode, ACP v1 is the version to speak, and a held tool call is the pause. The next action is the owner's: question 1 below.

## Next

1. Run the real-model check with `bun run real-model.ts` in `spikes/opencode-lockdown`. OpenCode's free models refused on 2026-11-30 with a retry time of about 21 hours, so try after 04:00 on 1 December, local time. With LM Studio open it can run sooner, with `bun run real-model.ts lmstudio/qwen/qwen3-30b-a3b-2507`.
2. Take an accessibility snapshot of a page in an embedded Electron tab, and act on it.
3. Write `docs/decisions/0001-stack.md` from [ARCHITECTURE §11](./docs/ARCHITECTURE.md): one row per part with its checked version.
4. Phase 1 step 1 starts with the design ([DESIGN.md](./docs/DESIGN.md)), then the checks marked "with the first app code" in [CHECKS.md](./docs/CHECKS.md).
5. Add the OpenSSF Scorecard workflow once the repository has a release to score.

## Questions

Each one waits for the owner.

1. The MCP server library. The Effect spike recommends Effect's `McpServer`: OpenCode called its tools, and a cancel interrupted the running handler. [ARCHITECTURE §11](./docs/ARCHITECTURE.md) says to decide in Phase 0, and it gives the import path as `effect/unstable/ai/McpServer`, which in Effect 4.1.6 is `effect/ai`. Choose the library, and may I correct the path and write ACP v1 into the same table?
2. The repository is public and has no licence file, so nobody may reuse the code yet. The README says "MIT (planned)". Add the MIT licence now, and under which copyright name? It blocks outside contributions.
3. `SECURITY.md` promises a first answer to a private report within seven days. Keep that number or change it.
4. Copy the writing and design skills into `.agents/skills`, so Codex and Gemini read the same rules as Claude Code? It downloads them, so it needs a yes. `pstack:unslop` was missing from the skill list of the session that wrote this, and its rules were read from the plugin's file on disk.
5. Send the four Claude Code questions in [ARCHITECTURE §3.5](./docs/ARCHITECTURE.md) to Anthropic. The answer is needed before Phase 2.
6. Register `applycalm.app` and `applycalm.dev`, and reserve `applycalm` on npm.

## Log

- 2026-11-30 The Effect spike's run script exits with 1 when a step gives the wrong result, as CodeRabbit asked on pull request 2.
- 2026-11-30 Ran the Effect spike under Bun and Node: OpenCode 2.4.3 driven by an Effect service, a tool built with Effect's `McpServer`, a held tool call as the pause, and cancel. See [spikes/effect-harness](./spikes/effect-harness/README.md).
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
