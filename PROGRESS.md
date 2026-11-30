# Progress

## Now

The project is in Phase 0 of the [roadmap](./docs/ROADMAP.md). Phase 0 is a set of small throwaway tests of the assumptions the design rests on.

The owner has not yet decided whether the OpenCode setup declares ApplyCalm's MCP server in the run's config with `codemode: false`. The reasons and the trade-offs are in [the lockdown write-up](./spikes/opencode-lockdown/README.md).

Next actions, in order:

1. Run the real-model check with `bun run real-model.ts` in `spikes/opencode-lockdown`. OpenCode's free models refused on 2026-11-30 with a retry time of about 21 hours, so try after 04:00 on 1 December, local time. With LM Studio open it can run sooner, with `bun run real-model.ts lmstudio/qwen/qwen3-30b-a3b-2507`.
2. Drive OpenCode from an Effect service. Start a session, give it one ApplyCalm tool built with Effect's `McpServer`, then pause and cancel a run. Use the lockdown probe's scripted model, so the test needs no real AI. This answers two open decisions: the MCP server library, and whether the ACP client works as an Effect service.
3. Take an accessibility snapshot of a page in an embedded Electron tab, and act on it.

Only the owner can do these:

- Send the four Claude Code questions in [ARCHITECTURE §3.5](./docs/ARCHITECTURE.md) to Anthropic.
- Register `applycalm.app` and `applycalm.dev`, and reserve `applycalm` on npm.

## Done

- The OpenCode lockdown probe ran on 2026-11-30. OpenCode 2.4.3 passes all four required items. See [spikes/opencode-lockdown](./spikes/opencode-lockdown/README.md).
- The name ApplyCalm was chosen and `applycalm.com` was registered on 2026-11-30.
