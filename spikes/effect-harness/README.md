# Spike: OpenCode from an Effect service, with a tool built on Effect's McpServer

Phase 0 asks two questions ([ARCHITECTURE §10](../../docs/ARCHITECTURE.md), items 3 and 9):

- Can ApplyCalm's Effect service, with the official ACP SDK, start an OpenCode session, give it ApplyCalm's MCP server, pause it and cancel it?
- Can one MCP tool built with Effect's `McpServer` be called from the first harness?

**Answer: yes to both, under Bun and under Node.** Run on 2026-11-30 with OpenCode 2.4.3, `effect` and `@effect/platform-node` 4.1.6, and `@agentclientprotocol/sdk` 2.12.0. Not run inside Electron, which is not installed yet.

## How it works

- `acp-client.ts` is the ACP client as an Effect service. Effect starts `opencode acp` with `ChildProcess` from `effect/process` and owns the process: it ends when the service's scope closes. The SDK's `client()` and `ndJsonStream` frame and type the messages. Each call is an `Effect` that fails with a typed `AcpError`.
- `mcp-server.ts` is ApplyCalm's stand-in tool server, built with `McpServer.layerStdio` and a `Toolkit` from `effect/ai`. `ac_ping` echoes its text. `ac_ask_user` waits until an answer file exists, the way a question card waits for a person. Each tool writes a line to a log, so the evidence comes from the tool and not from the model's text.
- `fake-model.ts` is a scripted model on `node:http`. A prompt `CALL <tool> <json>` makes it call that tool. After the tool result it replies `DONE` with the result.
- `run.ts` sets up a locked run folder the same way the lockdown probe does: the run config declares the tool server with `codemode: false` (the owner's decision of 2026-11-30), the agent allows `applycalm_*` and denies everything else, and the environment holds only the three `OPENCODE_` variables, a test home and an empty `OPENCODE_TEST_HOME`. Then it runs the steps below and writes `runs/<runtime>/result.json`. It exits with 1 and lists the failed steps when any step gives the wrong result.
- `version.ts` asks OpenCode for ACP versions 1 and 2.

Run it with `bun run.ts <pauseSeconds>` or `node run.ts <pauseSeconds>`. Node 26 runs the TypeScript files as they are.

## Results

| Step         | What the run did                                   | Bun 1.4.5                                                                                                                                                              | Node 26.13.1                                        |
| :----------- | :------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------- |
| Tool call    | Prompt asks for `ac_ping`                          | OpenCode offered `applycalm_ac_ping` and `applycalm_ac_ask_user` only. The tool log has the call. `end_turn`                                                           | Same                                                |
| Pause        | `ac_ask_user` held open, then answered             | Held for 5, 60 and 360 seconds. The prompt was still running at the end of each hold. After the answer, the model got `Springfield` and the turn ended with `end_turn` | Held for 10 seconds, same result                    |
| Cancel       | `session/cancel` while `ac_ask_user` was held open | The prompt returned `cancelled` within 22 to 31 ms. The tool server's handler was interrupted, so OpenCode passed the cancel on to the MCP server                      | `cancelled` within 17 to 36 ms, handler interrupted |
| After cancel | One more `ac_ping` in the same session             | Ran, `end_turn`. The tool server was the same process as before                                                                                                        | Same                                                |
| Scope closed | Effect's scope ends at the end of the run          | OpenCode was gone at once. Its tool server exited about 0.5 s later, when its input closed                                                                             | Same, about 0.5 s                                   |

The tool log of the Node run, in order: `ac_ping hello`, `ac_ask_user waiting`, `answered Springfield` ten seconds later, the second `waiting`, `interrupted` 84 ms later, `ac_ping after-cancel`. All six lines carry one process ID.

## Answers

1. **The ACP client works as an Effect service.** The SDK sits under it for framing and types only, as [ARCHITECTURE §3.1](../../docs/ARCHITECTURE.md) plans. Effect's `ChildProcess` gives the process ID, kills the process group when the scope closes, and has a `forceKillAfter` setting.
2. **Effect's `McpServer` works with OpenCode.** OpenCode found both tools and called them, and a cancel from OpenCode interrupted the running handler.
3. **ACP version 1.** Asked for version 2, OpenCode 2.4.3 answered 1. The SDK's version 2 entry point is marked experimental.
4. **ACP has no pause.** Its session methods are `new`, `load`, `list`, `delete`, `resume`, `close`, `set_mode`, `set_config_option`, `prompt` and `cancel`. ApplyCalm pauses a run by holding a tool call open: `ac_ask_user` waits for the person, and a browser tool can wait while the person has the tab. OpenCode waited for six minutes with no timeout. Cancel stops a held call at once.

## Findings for Phase 1

- **The import path in ARCHITECTURE §11 is out of date.** In Effect 4.1.6 the module is `effect/ai` (`McpServer`, `Tool`, `Toolkit`, `McpProtocol`), not `effect/unstable/ai`. Its documentation still marks it `@stability unstable`.
- **The tool server parses input, and lets extra fields through.** Called by hand, `ac_ping` refused a missing `text` and a number in `text` with error `-32602` before its handler ran. A call with an unknown field ran. Effect lists each input schema with `additionalProperties: true`. Rule 26 asks every `ac_` tool to parse its input with a schema. Whether an unknown field must be refused is for the guard's task to decide.
- **Tool hints default to the worst case.** Each tool is listed with `destructiveHint: true` and `openWorldHint: true` unless it sets them.
- **A child of OpenCode outlives OpenCode for about half a second.** The tool server exits when its input closes. ApplyCalm's run shutdown should wait for it, or a fast restart could see two tool servers.
- **`@effect/platform-node` brings ten packages with it.** `@effect/platform-node-shared`, `undici`, `ws` and `@types/ws`, and as a required peer `redis` 6.4.0 with its five `@redis/` packages. The spike did not check which of them load at run time.
- **The release-age rule worked.** `bun install` refused `effect` and `@effect/platform-node` 4.1.7, published three days before, with `blocked by minimum-release-age: 259200 seconds`.

## Not tested

- Electron's main process. The Node run is the closest stand-in until the Electron spike.
- A real model. The scripted model calls exactly the tool the prompt names.
- What OpenCode does when the tool server crashes mid-call.
