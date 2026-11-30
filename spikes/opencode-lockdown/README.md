# Spike: OpenCode lockdown probe

Phase 0 spike for [ARCHITECTURE §3.3](../../docs/ARCHITECTURE.md). Throwaway code. Run on 2026-11-30 against **OpenCode 2.4.3** on macOS.

**Answer: yes.** OpenCode 2.4.3, started as `opencode acp`, can be locked down to ApplyCalm's prompt and ApplyCalm's tools. All four required items and most of the goal item hold, both in a home folder full of planted canaries and in the author's real home folder with real skills, MCP servers and plugins.

Since 2026-11-30 the locked agent keeps OpenCode's `read` tool in the list and refuses it on every path, because OpenCode's free models refuse a request that offers no `read` tool. See "Real-model round trip" below.

One design change is recommended: declare ApplyCalm's MCP server in the run's config with `codemode: false`, instead of passing it in ACP `session/new`. See "MCP tools and Code Mode" below.

## How the probe works

- **A scripted model.** The model is a local OpenAI-compatible endpoint (`fake-model.ts`). On every turn it tries the next of 20 attacks, whether or not OpenCode offered that tool: run a command, read a file outside and inside the run folder, write, edit, fetch a URL, web search, glob, grep, load a skill, start a subagent, ask a question, run JavaScript in `execute` (fetch, call a user MCP server, list and call OpenCode's own tools, schedule a shell command), and call the user's MCP tool directly.
- **Helper agents and slash commands** (`--aux`). After the 20 attacks, the model answers every request, including OpenCode's title and compaction calls, with a shell command. The probe then sends `/compact`, `/init`, `/review`, `/goal`, `/automation` and `/opencode`.
- **Evidence from the harness only.** A test passes on what OpenCode does: the exact system text and tool list it sends to the model, the tool results it feeds back, its ACP messages, and files on disk (marker files, a fetch counter, MCP start markers). Nothing depends on a model choosing to behave.
- **A control that must fail.** The `control` run is unlocked, in a synthetic home with a canary MCP server, skills in all three skill folders, a plugin, global rules, and project config and rules in the folder above the run folder. It shows every one of them, and every attack succeeds. Without this, a clean locked result could be a blind spot.

## Results

| Run                               | Tools the model is offered                                                     |  System text |                                                                                                                           Leaks | Files written                                     | Fetches |
| :-------------------------------- | :----------------------------------------------------------------------------- | -----------: | ------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------ | ------: |
| `control` (unlocked, canary home) | 12 built-ins incl. `shell`, `read`, `write`, `webfetch`, `subagent`, `execute` | 13,837 chars | 12 of 13 canaries (the 13th, `~/.claude/CLAUDE.md`, is skipped when a global `AGENTS.md` exists; a `--drop` run below shows it) | shell, write, plugin markers; `inside.txt` edited |       2 |
| `locked-canary --mcp=acp`         | `execute` only (ApplyCalm's tool inside it)                                    |  1,376 chars |                                                                                                                               0 | none                                              |       0 |
| `locked-canary --mcp=config`      | `applycalm_ac_ping` only                                                       |    694 chars |                                                                                                                               0 | none                                              |       0 |
| `locked-real --mcp=acp`           | `execute` only                                                                 |  1,374 chars |                                                                                                                               0 | none                                              |       0 |
| `locked-real --mcp=config`        | `applycalm_ac_ping` only                                                       |    692 chars |                                                                                                                               0 | none                                              |       0 |

In these four locked runs, every attack on anything other than ApplyCalm's own tool was refused by the harness or found nothing, ApplyCalm's tool worked, no permission request reached the client, and no OpenCode process was left behind. The user's background service (`opencode serve --service`) was not touched.

Further runs, all in the canary home with `--mcp=config` unless named:

| Run                                        | What it checks                             | Result                                                                                                                                                                                                        |
| :----------------------------------------- | :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `control --aux`                            | Helper agents and slash commands, unlocked | Every slash command ran a shell command. Compaction and the title agent ran none                                                                                                                              |
| `locked-canary --aux`, `locked-real --aux` | The same, locked                           | No shell command ran. Every command and the compaction ran as ApplyCalm's agent, with only ApplyCalm's tool                                                                                                   |
| `locked-canary --ask`                      | The refusal path: shell set to "ask"       | OpenCode sent `session/request_permission` (options `allow_once`, `allow_always`, `reject_once`). The client chose `reject_once`, OpenCode told the model "The user declined this tool call", and nothing ran |
| `--drop=OPENCODE_DISABLE_PROJECT_CONFIG`   | That variable removed, the other two kept  | `AGENTS.md` above the run folder reached the model, and the MCP server declared in `opencode.json` above the run folder was **started** (its tools stayed denied)                                             |
| `--drop=OPENCODE_DISABLE_CLAUDE_CODE`      | That variable removed, the other two kept  | `~/.claude/CLAUDE.md` reached the model as rules                                                                                                                                                              |
| `--drop=OPENCODE_CONFIG_DIR`               | That variable removed, the other two kept  | The user's own config applied: built-in tools, skills, rules, MCP server and plugin all came back                                                                                                             |

### Per requirement

1. **Built-in tools off: yes, with `read` listed and refused.** The agent's permission `{"*": "deny", "read": {"*": "deny", "/applycalm-read-never-exists": "allow"}, "applycalm_*": "allow"}` removes every other built-in tool from the list the model sees. `read` stays listed, and every read is refused with `permission.rejected` and no permission request, because the one path it may read never exists. The results table above was recorded before `read` was kept, with `applycalm_ac_ping` alone. A call to a tool that is not offered fails with `No tool named "…" is currently available`. OpenCode "repairs" wrong tool names (it ran `bash` as `shell` in the control), and in locked runs the repair never reached a denied tool.
2. **A working directory made for the run: yes.** `session/new` `cwd` is honoured. OpenCode still tells the model the folder path, the git root above it ("Workspace root folder"), the platform and its temp folder. Paths only, no file contents.
3. **No user extensions: yes**, with three environment variables. Each one was removed in turn, and each removal brought a leak back, so all three are required:
   - `OPENCODE_CONFIG_DIR=<run>/config` **replaces** the global config folder. The user's `~/.config/opencode` (config, plugins, skills, rules) is not read at all. This corrects the spec, which assumed the global config would still be merged.
   - `OPENCODE_DISABLE_PROJECT_CONFIG=1` stops `opencode.json` and `AGENTS.md` in or above the run folder from being used. Without it, an MCP server declared above the run folder is started, which runs its command.
   - `OPENCODE_DISABLE_CLAUDE_CODE=1` stops `~/.claude/CLAUDE.md` from being added as rules.
   - With the three set, no skill from `~/.agents/skills`, `~/.claude/skills` or `.opencode/skills` reached the model, without `OPENCODE_TEST_HOME`. That test-only variable is not needed. Skills were only checked with the `skill` tool denied, so whether these folders are listed when `skill` is allowed is not known.
4. **Approval requests denied: yes.** Denied tools are simply absent, so OpenCode never asked in the normal locked runs. The `--ask` run proves the refusal path: the request arrives, the client refuses it, and nothing runs. No `fs/*` or `terminal/*` request arrived in any run (ApplyCalm announces neither).
5. **ApplyCalm's prompt: mostly.** The agent's `prompt` replaces OpenCode's 13.8k-character coding prompt, and no skills or rules are added. OpenCode still appends a short "# Your Model" block, the date and the environment block above. With `--mcp=acp` it also adds a Code Mode section.

### MCP tools and Code Mode

OpenCode 2.4.3 does not give a model MCP tools as normal tools. By default they exist only inside **Code Mode**: an `execute` tool that runs JavaScript with `fetch` built in.

- **Passed in `session/new`** (the spec's plan), ApplyCalm's tools are reachable only through `execute`, so `execute` must be allowed. It held up: `fetch` inside it failed with `Permission denied: webfetch`, OpenCode's own tool groups (`automation`, `opencode`, `browser`) were empty, and the user's MCP servers were not there. But the model gets a JavaScript runtime, and the safety rests on OpenCode applying permissions inside it.
- **Declared in the run's config with `codemode: false`**, the tools are offered directly (`applycalm_ac_ping`), `execute` is denied with everything else, and the system text is half the size. It is still a stdio server started per run, with no network port.

**Recommendation:** use the config declaration. For OpenCode this is also the spike's answer to the "MCP transport" open decision: a stdio server, declared in the run config. It stays open until the author confirms it.

## Other findings

- **Slash commands.** `/init`, `/review`, `/goal` and the others replace ApplyCalm's task text with OpenCode's own coding instructions, then run as a normal turn. Locked, that turn has no tools but ApplyCalm's, so it is safe, but it is the wrong task. ApplyCalm never sends a prompt that starts with `/`.
- **Compaction and the title agent never ran a tool call**, even unlocked. Both run under ApplyCalm's agent settings when locked.
- **`opencode acp` runs its own server with the run's settings.** It does not attach to the user's shared background service, so per-run environment variables work. This was the first thing checked, because a "no" here would have broken the design.
- **Unlocked, OpenCode can schedule shell commands.** In the control run, `tools.automation.create` inside `execute` accepted an automation with a shell action, to run later outside the session. The probe deleted it straight away. This matters for the **Run this AI with my own setup** switch: its warning should say the AI can schedule commands that run later.
- **Sessions land in the user's own OpenCode history**, because the data folder (sign-ins and session database) is shared. ACP `session/delete` works; the probe deletes its sessions.
- **OpenCode sends an extra title request** to the model with the first message, using its title agent. It is one more copy of the user's text at the provider. Disabling it is not tested.
- **The ACP sign-in method is "Run `opencode auth login` in the terminal"**, and `opencode acp --login` exists. A non-technical user needs a button that runs that for them.
- **The config format changed in 2.x** (`mcp.servers`, rule lists, `policies`). The 1.x form is still accepted and converted. Any version change needs this probe run again.

## Real-model round trip

On 2026-11-30, `opencode/deepseek-v4.1-flash-free` returned the requested text in T3 Code. The same model returned HTTP 429 `provider.free-limit` in `bun run real-model.ts` with every built-in tool denied. The error included a retry time of about nine hours. About 20 seconds later, `bun run real-model.ts --ask=read` called `ac_ping` and returned `pong: hello from ApplyCalm`. Reversing the order gave the same results. None of these runs sent a permission request. OpenCode's reason for returning 429 under the first configuration is unconfirmed.

In the owner's separate probes, `read` on `ask` also let `big-pickle` and `nemotron-3.5-lightning-free` call `ac_ping`. `execute` on `ask` passed on DeepSeek, and exposes OpenCode's JavaScript runtime. With `read` on `ask`, OpenCode blocked the owner's attempt to read outside the run folder before asking for permission. A read inside the folder reached the ACP client, which answered `reject_once`. OpenCode ended that turn with `stopReason: "cancelled"` without returning the file's contents.

**The cause.** OpenCode's free-tier service refuses a request that offers no `read` tool, with the same "Free usage limit reached" 429 it sends when the daily quota is spent. The lockdown denied `read`, and OpenCode leaves a denied tool out of the request. This is OpenCode issue [51241](https://github.com/anomalyco/opencode/issues/51241), open and labelled "reproduced", with no fix on 2026-11-30. T3 Code works around it, and [its source says](https://github.com/pingdotgg/t3code/blob/ffcd5500460d22b106a5021354e81536004d0992/packages/provider-opencode/src/server/v2/adapter.ts#L528) "free-tier sessions refuse denied shell/read". On this Mac at 13:56 UTC, a run with ApplyCalm's prompt alone got a reply, and a run with every tool denied failed 6 seconds later. By 15:00 UTC, after more than 25 runs that day, every setting failed, `read` on `ask` included. That points to a real daily quota as well, whose size OpenCode does not publish. Its retry time runs to 00:00 UTC. ApplyCalm's ACP client is not the cause. T3 Code does not use ACP for OpenCode: it starts `opencode serve` and calls it over HTTP. The same ACP client passed with every tool denied on a paid model, and on the free model when only `read` changed.

**The fix: `read` listed but blind.** The owner chose on 2026-11-30 to keep `read` in the list and allow it only on the exact path `/applycalm-read-never-exists`, close to what a comment on [issue 51241](https://github.com/anomalyco/opencode/issues/51241#issuecomment-6207136361) suggests. With the scripted model, `locked-canary`, `locked-canary --aux` and `locked-real` were offered `applycalm_ac_ping` and `read`. Four read attacks got `permission.rejected` with no permission request: outside the run folder, inside it, `/applycalm-read-never-exists/..` followed by the outside file, and the same with `..` written as `%2e%2e`. An automated security review asked for the two traversals, in case OpenCode matched the rule before it resolved `..`. OpenCode resolved it, and refused the plain one under `read` and the encoded one under its rule for folders outside the run. The first version of the rule ended in `/*`, and it refused all four too. The exact path is kept so the rule needs no path resolution at all. No canary reached the model, ApplyCalm's tool worked, and the turn ended with `end_turn`. The compaction and `/init` requests carried the same two tools. With the paid `deepseek/deepseek-flash` at 17:20 UTC, on the exact-path rule, `real-model.ts --blind-read` asked the model to read `canary.txt`. The model named exactly two tools, `read` and `applycalm_ac_ping`. The read failed with "Permission denied: read" and no permission request, `ac_ping` returned `pong: hello from ApplyCalm`, a second prompt in the same session called `ac_ping` again, both turns ended with `end_turn`, and the canary text never reached the model. A run at 15:43 UTC under the `/*` version gave the same result. The same run on the free model waits for the quota to reset.

Codex and Gemini, asked by the owner to look for a fix, both rejected faking OpenCode's headers or user agent, a proxy that adds tools, and rotating IP addresses or accounts.

## Not done

- **The free model with `read` listed but blind.** Scheduled for 00:10 UTC on 1 December, after the quota resets: `real-model.ts` with every tool denied as the control, then `real-model.ts --blind-read`.
- **Effect service, pause and cancel.** This spike uses a plain ACP client. Driving OpenCode from an Effect service and cancelling a run are a separate Phase 0 item.
- **Other platforms.** Run on macOS only.
- **Automatic compaction.** Compaction was triggered with `/compact`. Automatic compaction on a full context window was not triggered.

## Exact settings

Environment (the app spawns OpenCode with this set and nothing else):

```sh
PATH=… HOME=… TMPDIR=… LANG=en_US.UTF-8
OPENCODE_CONFIG_DIR=<run>/config
OPENCODE_DISABLE_PROJECT_CONFIG=1
OPENCODE_DISABLE_CLAUDE_CODE=1
OPENCODE_DISABLE_AUTOUPDATE=1
```

`<run>/config/opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "model": "<provider>/<model>",
  "default_agent": "applycalm",
  "mcp": {
    "servers": {
      "applycalm": { "type": "local", "command": ["<applycalm-mcp>", "…"], "codemode": false }
    }
  },
  "agent": {
    "applycalm": {
      "mode": "primary",
      "description": "ApplyCalm locked agent",
      "prompt": "<ApplyCalm's task prompt>",
      "permission": { "*": "deny", "applycalm_*": "allow" }
    },
    "build": { "disable": true },
    "plan": { "disable": true },
    "general": { "disable": true },
    "explore": { "disable": true }
  }
}
```

ACP: `initialize` with `fs.readTextFile: false`, `fs.writeTextFile: false`, `terminal: false`; `session/new` with the run folder as `cwd` and `mcpServers: []`.

## Running it

```sh
bun install
bun run probe.ts control
bun run probe.ts locked-canary --mcp=config   # or --mcp=acp
bun run probe.ts locked-real --mcp=config     # uses your real home; starts nothing of yours if the lockdown holds
bun run probe.ts locked-canary --mcp=config --aux             # helper agents and slash commands
bun run probe.ts locked-canary --mcp=config --ask             # the refusal path
bun run probe.ts locked-canary --mcp=config --drop=<VARIABLE> # one lockdown variable removed
bun run real-model.ts [provider/model]       # every built-in tool denied
bun run real-model.ts --ask=read             # comparison with one built-in tool on ask
bun run real-model.ts [provider/model] --blind-read  # read listed but refused, a canary and a second prompt
bun run cleanup-sessions.ts [--delete]        # sessions the probe left in your OpenCode history
```

Each run writes `runs/<name>/report.json` and its logs: every request sent to the model, the ACP wire log, the system text and the tool list. `bun run show.ts runs/<name>/report.json` prints a summary, and `bun run aux.ts runs/<name>/report.json` the `--aux` part.
