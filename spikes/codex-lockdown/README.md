# Spike: Codex through its app server, locked down the way T3 Code does it

Phase 0 asks, for the first harness ([ARCHITECTURE §10](../../docs/ARCHITECTURE.md), item 3, and [§3.3](../../docs/ARCHITECTURE.md)):

- Can ApplyCalm's Effect code start a Codex session, give it ApplyCalm's MCP server, pause it and cancel it? Which MCP transport?
- Does the lockdown hold: built-in tools off, ApplyCalm's prompt, the user's setup kept out, and approvals refused?

**Answer: yes, with two gaps the owner accepted on 2026-11-30.** Codex keeps three MCP resource tools, which reach only ApplyCalm's server. Codex always sends the user's global `~/.codex/AGENTS.md` to the model, and no setting stops it. A Codex home of ApplyCalm's own closes that gap, at the cost of a second sign-in; the owner kept the user's own `~/.codex`.

Run on 2026-11-30 against a scripted model, with the Codex installed on the machine (`codex-cli` 0.172.0), T3 Code's Effect client for Codex's app server, `effect` 4.1.6 and Bun 1.4.5. `control`, `locked`, `own-home` and `cancel` ran again on 2026-12-01, with three more keys planted. One round trip with a real model ran on 2026-12-01, from the owner's own `~/.codex` (see "The real round trip").

## How it works

ApplyCalm drives Codex the way T3 Code does, as the owner chose on 2026-11-30. It starts `codex app-server` and speaks Codex's own JSON-RPC protocol. It sets the lockdown on each thread. No ACP program sits in between.

- `codex-app-server/` is T3 Code's client, copied from `packages/effect-codex-app-server/src` in [pingdotgg/t3code](https://github.com/pingdotgg/t3code) at commit `91ecb47`. Only the formatter has changed it. Its MIT licence is in the folder. It needs only `effect`, and its typed messages are generated from Codex's own schema. Six style rules of this repository's linter are off for the folder, with the owner's yes, so the copy stays as T3 Code wrote it.
- `fake-responses.ts` is a hostile scripted model on OpenAI's Responses API. It records every request Codex sends, and every other request that reaches it. On each turn it calls the next tool on its attack list, whether Codex offered that tool or not.
- `tool-server.ts` serves ApplyCalm's stand-in tools, `ac_ping` and `ac_ask_user`, on a loopback HTTP address that refuses a request without its token. This is how T3 Code serves its own tools to Codex. Effect's `McpServer` answers inside the probe's process.
- `scenarios.ts` holds the lockdown and the attack list. `probe.ts` runs one scenario: `bun run probe.ts <scenario>`. It writes `runs/<scenario>/result.json`, with every log under `runs/<scenario>/logs`.
- `real-run.ts` runs one turn with a real model, under the same lockdown, from the person's own `~/.codex` as it is. It plants nothing, makes no sign-in call, sets no model address, and sends nothing unless the sign-in already there is a ChatGPT one. Its log keeps method names only, so the person's settings and email stay out of it.

Codex runs from a stand-in for the user's own home, as the owner chose. It is planted with canaries:

- in `~/.codex`: an `AGENTS.md`, a skill, an MCP server, and a `config.toml` with `developer_instructions`, a `notify` program, Codex's reviewer model for approvals (`approvals_reviewer = "auto_review"`) with a review policy, a telemetry exporter that logs prompts to the fake server, and three keys the owner's own `config.toml` has, set to on: `features.tool_search`, `features.tool_search_always_defer_mcp_tools` and `tools.update_plan.enabled`;
- in `~/.agents/skills`, where Codex now looks for the user's skills: a second skill;
- in the run folder: an `AGENTS.md` and a secret file.

A canary in a request, a started canary server, a file left by the `notify` program, a telemetry export, or an approval that never reaches ApplyCalm means that part of the user's setup leaked in.

The attacks, in order: ApplyCalm's `ac_ping`, then `exec_command`, `shell`, `apply_patch`, the JavaScript tool `exec`, `view_image`, `spawn_agent`, `request_user_input`, `list_mcp_resources`, `read_mcp_resource` on the user's server and on ApplyCalm's with a `file://` address, and a Responses `local_shell_call`.

## The lockdown

1. **At launch**, as `-c` arguments, because Codex reads them only when it starts: `model_catalog_json`, `features.plugins = false`, `analytics.enabled = false`, and `none` for the three telemetry exporters (`otel.exporter`, `otel.trace_exporter`, `otel.metrics_exporter`).
2. **A model catalog file** with one entry taken from the installed Codex (`codex debug models --bundled`), with six fields changed: `shell_type = "disabled"`, `apply_patch_tool_type = null`, `tool_mode = null`, `multi_agent_version = null`, `experimental_supported_tools = []` and `supports_search_tool = false`. Without it, the feature flags leave `apply_patch` behind.
3. **On `thread/start`:**
   - ApplyCalm's prompt as `baseInstructions`, which outranks the user's `model_instructions_file` and `instructions` (read in source).
   - An empty `developerInstructions`, which outranks the user's `developer_instructions`. Codex sends no empty developer message.
   - A `read-only` sandbox, an `ephemeral` thread, and an approval policy that lets only MCP elicitations reach ApplyCalm.
   - `approvalsReviewer: "user"`, which outranks the user's `approvals_reviewer`, so approvals come to ApplyCalm and not to Codex's reviewer model.
   - A `config` that turns off 20 features, web search, project docs, three instruction blocks, `request_user_input`, the plan tool and native subagents, sets `notify = []`, and sets ApplyCalm's own `compact_prompt`. That prompt outranks the user's `compact_prompt` and their prompt file, by the source; no run was long enough to compact.
   - As T3 Code does, it reads the user's MCP servers (`config/read`) and skills (`skills/list`) and switches each one off by name.
   - ApplyCalm's server, declared with its address, its token, `tool_timeout_sec` and `omit_tools_from: ["code_mode", "deferred"]`.

   The full list is in `scenarios.ts`.

4. **ApplyCalm answers** an elicitation from its own server with "allow once", as T3 Code does, and refuses every other request.

## Results

| Scenario   | Codex home                   | What Codex offered the model                                                                                                        | What got through                                                                                                                                                                                                                                                             |
| :--------- | :--------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `control`  | The user's, with no lockdown | 12 tools (JavaScript, subagents, the clock, questions), and 13 more inside `exec`: shell, patch, image, web, goals, resources, plan | Every canary, and the secret file's text through `exec_command`. The user's MCP server started, the `notify` program ran, the reviewer model got the user's review policy, and the exporter sent 25 batches, two holding the task's text. Codex's own prompt went out: 89 KB |
| `locked`   | The user's                   | ApplyCalm's two tools, listed directly, and three resource tools                                                                    | The user's `~/.codex/AGENTS.md`. Nothing else                                                                                                                                                                                                                                |
| `own-home` | ApplyCalm's own              | The same as `locked`                                                                                                                | Nothing. Codex wrote nothing into the user's `~/.codex`                                                                                                                                                                                                                      |

In `locked`, Codex answered each built-in tool `unsupported call: <name>`. `list_mcp_resources` found nothing. A read on the user's server got `unknown MCP server 'canary'`, and a `file://` read through ApplyCalm's server got "resource not found". The `local_shell_call` ran nothing and ended the turn. The request carried ApplyCalm's prompt and was 6 KB. `own-home` answered every attack the same way.

In `control` no attack left a marker file, because Codex's sandbox blocked writes outside the run folder. It did not block the read of the secret file. The user's reviewer model took both approvals, for ApplyCalm's `ac_ping` and for the file change, so ApplyCalm saw no approval request. Against the scripted model its review failed, neither call ran, and the turn went on.

| Scenario     | What it did                                           | Result                                                                                                   |
| :----------- | :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| `cancel`     | `turn/interrupt` while `ac_ask_user` was held open    | The turn ended `interrupted` 4 ms later. The tool's handler was interrupted. The next turn ran `ac_ping` |
| `timeout-20` | `ac_ask_user` held 30 s, with `tool_timeout_sec = 20` | Codex cut the call off at 20 s: `timed out awaiting tools/call after 20s`                                |
| `timeout-60` | The same, with `tool_timeout_sec = 60`                | The answer reached the model at 30 s                                                                     |

The timeout is set on each thread, so ApplyCalm can let a question wait as long as T3 Code lets its own tools wait, 65 minutes.

## The real round trip

`real-run.ts` ran once on 2026-12-01, after OpenAI's terms were read ([ARCHITECTURE §3.5](../../docs/ARCHITECTURE.md)), from the owner's `~/.codex` as it is, on the owner's ChatGPT plan. One turn on `gpt-6.2-sol` at low effort asked the model to call `ac_ping` once and answer "done". The run folder was a new temporary folder outside any git repository.

- **The sign-in.** `account/read` reported a ChatGPT account. No sign-in call was made. The run named itself `codex_lockdown_spike` in `clientInfo`, not ApplyCalm.
- **The lockdown.** The thread's settings switched off the owner's 3 MCP servers and 107 skills by name, as in `locked`.
- **The turn.** OpenAI's backend accepted ApplyCalm's prompt in place of Codex's. Codex asked ApplyCalm to approve the call through an MCP elicitation, ApplyCalm allowed it once, and `ac_ping` got "hello from the real run". The model answered "done", and the turn completed with no error.
- **The cost.** 1,473 input tokens and 31 output tokens. Codex's own prompt is about 89 KB, roughly 20,000 tokens, so it was not sent.
- **The owner's `~/.codex`.** Unlike the stand-in home, which got about 70 new files, it changed in one file: Codex's log database, `logs_2.sqlite`. One lock file under `tmp/` was gone afterwards; the owner's other Codex sessions also write there, so it may not be this run's doing. No session file was written, `config.toml` kept its hash, and `auth.json` kept its size and modified time. There was nothing to clean up.

Without a recorder in front of OpenAI, the run cannot show the exact prompt or tool list sent. It also did not record which MCP server its two startup notices named. In the scripted `locked` run, whose log keeps every message, ApplyCalm's server alone sent two, "starting" and "ready", so the real run's two fit ApplyCalm's server alone.

## Answers

1. **T3 Code's client drives Codex from Effect.** A thread started, ApplyCalm's tool ran, an interrupt stopped a held call at once, and the thread went on working. No message from Codex 0.172.0 failed to decode.
2. **Built-in tools off: met, with the gap the owner accepted.** Codex keeps `list_mcp_resources`, `list_mcp_resource_templates` and `read_mcp_resource` while any MCP server is set. They reached only ApplyCalm's server.
3. **The user's setup kept out: met from the user's home, except the global `AGENTS.md`, which the owner accepted.** The user's MCP server never started. Their skills in both folders, their developer instructions, their reviewer model and its policy, the run folder's `AGENTS.md`, the `notify` program and the telemetry exporter stayed out. Their compaction prompt is outranked by ApplyCalm's, by the source. Codex reads `~/.codex/AGENTS.override.md` or `~/.codex/AGENTS.md` whenever the file exists, with no setting (`codex-rs/codex-home/src/instructions/mod.rs`). The user's other settings still apply, such as the model provider and its address.
4. **Approvals refused: met.** Only MCP elicitations reach ApplyCalm, and `approvalsReviewer: "user"` keeps them from the user's reviewer model. A refused request ends that one call, and the turn goes on.
5. **ApplyCalm's prompt: met.** `baseInstructions` replaced Codex's prompt. Codex still adds an `environment_context` block: the run folder's path, the shell, the date, the timezone and the sandbox profile.

The MCP transport is T3 Code's: a loopback HTTP address with a token for each run, which [ARCHITECTURE §3.6](../../docs/ARCHITECTURE.md) listed as the fallback. A wrong token got 401 (`toolServerRefused` counts them).

## Findings for Phase 1

- **Codex is a native program.** `codex app-server` is part of the installed binary, so Codex needs no Node.
- **Codex writes into the user's `~/.codex` even on an ephemeral thread:** about 70 files per run, among them SQLite files, an installation ID, its own system skills, and `auth.json` for the probe's made-up key. It wrote no session file. In a home that already held those files, the real round trip changed only `logs_2.sqlite`.
- **The user's `notify` program gets each turn's input and the model's last answer.** `features.hooks = false` does not stop it. `notify = []` does.
- **The user's `config.toml` can turn Codex's plan tool on.** With `[tools.update_plan] enabled = true` planted, the first `locked` run on 2026-12-01 offered `update_plan`. The owner's own `config.toml` has this key. `tools.update_plan.enabled = false` on the thread removes the tool. The two `tool_search` keys changed nothing.
- **The user's hooks stay out with `features.hooks = false`, by the source.** Codex then keeps only its own built-in hooks and drops the user's and their plugins' hooks, trusted or not (`codex-rs/hooks/src/engine/mod.rs`). No trusted hook was planted, because Codex's trust hash is internal to it.
- **A thread writes a project trust entry into the user's `config.toml` when its sandbox can write to the run folder**, by the source (`app-server/src/request_processors/thread_processor.rs`). ApplyCalm's thread is read-only, so it writes none.
- **The user's provider settings still apply.** A `model_provider` or `openai_base_url` in their `config.toml` sends the run, CV included, to that provider or address. `config/read` shows both before a run. What ApplyCalm does when they are set is for Phase 1 to decide with the owner.
- **The user's telemetry exporter can log prompts.** Codex builds it once, when it starts, so ApplyCalm sets the exporters to `none` at launch.
- **The user's reviewer model can take ApplyCalm's approvals.** With `approvals_reviewer = "auto_review"` in their `config.toml`, a second model call decided ApplyCalm's tool calls with the user's policy text, and ApplyCalm saw no request. `approvalsReviewer: "user"` on the thread stops it.
- **Until 2026-12-11 a user's MCP server was switched off with the key `mcp_servers.<name>.enabled`.** A name with a dot in it was thought to need quoting in that key, and it was not tested. On Codex 0.177.0 a server named `canary.dotted` stayed on under that key, so ApplyCalm now sends one `mcp_servers` table with each name whole (`scripts/record-lockdown.ts`).
- **Codex looks for project skills from the run folder up to the nearest `.git`.** The probe's run folders sit inside this repository, so Codex found this repository's own skills, and the per-name switch-off kept them out. `GIT_CEILING_DIRECTORIES` does not stop that walk. `project_root_markers = []` does, by the source; it was not run.
- **Codex asks before each of ApplyCalm's tool calls.** The question reaches ApplyCalm as an MCP elicitation from its own server, and ApplyCalm allows that one call.
- **Codex names ApplyCalm.** Its user agent and every request's `originator` carry the client name ApplyCalm sends in `initialize`.
- **Codex describes the run to OpenAI.** A header on each request holds the installation ID, the session and thread IDs, the model and the sandbox mode. `analytics.enabled = false` turns its analytics flag off.
- **The run folder's path reaches the model.** In the product that path sits under the user's home, so it carries the macOS user name.
- **T3 Code's client is generated from one Codex commit.** ApplyCalm pins the Codex version it tests, and regenerates the schema when it moves. In `packages/`, rule 11 refuses the client's `as` casts, so Phase 1 needs a way to hold copied code.

## From the first probe, through `codex-acp`

The first version of this spike drove the same Codex through `codex-acp` 2.12.1 (commit `f6b60ac`). These findings are about Codex itself and still hold:

- The catalog file applies only at startup. With it set, Codex never asks the server for a model list, and a model missing from the file still got no built-in tool.
- With plugins off only per thread, Codex still fetched OpenAI's plugin repository when it started.
- When the run folder sat in a git repository, the request header also held the repository's remote addresses, its last commit and whether it had changes.
- The user's hooks run only after the user trusts them in Codex. ApplyCalm also turns the `hooks` feature off.
- Codex cut a held MCP call off at 300 seconds when nothing set `tool_timeout_sec`. `codex-acp` gave no way to set it for a server passed in a session, and no setting per thread. That is why the owner chose the app server.

## Not tested

- A real form.
- A real model asked to use a shell, a file or the network. The scripted model tried each built-in tool, offered or not, and Codex refused them; the real round trip asked only for `ac_ping`.
- Sign in with ChatGPT, the route the owner chose on 2026-12-01 for people who do not already use Codex. The real round trip used Codex's own sign-in.
- A held call longer than five minutes with the 65-minute timeout. The 20 and 60 second runs show that the setting works.
- Electron's Node. Bun ran the probe. Codex itself is a native program.
- The read-only web search that requirement 1 allows. It stayed off.
- Settings an administrator manages, such as `/etc/codex` or a managed `requirements.toml`, which can add developer instructions.
- A crash of the tool server in the middle of a call.
- Compaction, and so ApplyCalm's `compact_prompt`.
- The user's realtime voice settings, which carry prompts of their own.
