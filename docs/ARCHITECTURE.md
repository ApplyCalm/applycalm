# Technical Architecture: ApplyCalm

**Version:** 0.2
**Platforms:** macOS, Windows, Linux. Phone companion in a later phase.
**Language:** TypeScript, strict mode in every package.

---

## 1. The model: a bridge, not an agent

ApplyCalm does not contain an AI agent. It is the client that connects two things:

- **An AI harness the user chose** (Codex, Claude Code, or another agent), installed as published by its vendor and signed in by the user.
- **ApplyCalm's job tools**: the built-in browser, the user's profile, saved answers, the CV engine and the playbooks.

Each application is a **thread**, as each task is in T3 Code. ApplyCalm starts a harness session for the thread with a task brief, the harness calls ApplyCalm's tools, and ApplyCalm shows the activity and enforces the safety rules. A thread can move to another harness, and can ask another harness for help (see §3.7).

For the full list of T3 Code features and which ones ApplyCalm takes, see [T3_FEATURES.md](./T3_FEATURES.md).

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                     ApplyCalm desktop app (Electron)                      │
│                                                                           │
│  ┌───────────────────────────┐      ┌──────────────────────────────────┐  │
│  │ UI (React)                │      │ Built-in browser                 │  │
│  │ • Applications            │      │ • Saved profile (cookies, logins)│  │
│  │ • Workspace, CV diff      │      │ • User and agent share one tab   │  │
│  │ • Profile, saved answers  │      └───────────────▲──────────────────┘  │
│  └─────────────┬─────────────┘                      │ CDP                 │
│                │ IPC                                │                     │
│  ┌─────────────▼────────────────────────────────────┴──────────────────┐  │
│  │                         Main process                                │  │
│  │                                                                     │  │
│  │  ┌────────────────┐   ┌──────────────────┐   ┌───────────────────┐  │  │
│  │  │ Harness bridge │   │ MCP tool server  │   │ Browser engine    │  │  │
│  │  │ Codex client,  │   │ the only tools   │──►│ • snapshot / act  │  │  │
│  │  │ ACP client     │   │ the agent has    │   │ • tab ownership   │  │  │
│  │  └───────┬────────┘   └────────▲─────────┘   │ • action guard    │  │  │
│  │          │                     │             └───────────────────┘  │  │
│  │          │                     │             ┌───────────────────┐  │  │
│  │          │                     └────────────►│ Workspace store   │  │  │
│  │          │                                   │ SQLite + files    │  │  │
│  └──────────┼───────────────────────────────────┴───────────────────┴──┘  │
└─────────────┼─────────────────────────────────────────────────────────────┘
              │ Codex's app server protocol, or ACP (Agent Client Protocol), over stdio
┌─────────────▼─────────────────────────────────────────────────────────────┐
│  AI harness (official, unmodified, user signed in)                        │
│  built-in shell, file and network tools OFF; ApplyCalm's MCP tools only   │
└─────────────┬─────────────────────────────────────────────────────────────┘
              │ the vendor's API, with the user's own account
              ▼
        AI provider
```

### Why Electron

1. One installer for ApplyCalm itself, with no Node, Python or terminal for the user. Some harnesses need Node of their own (see §3.4).
2. Electron is Chromium, so there is no separate browser download for the desktop app.
3. An embedded web view can show any site, with its own saved profile, without the framing restrictions an `<iframe>` hits.
4. Built-in auto-update and OS-level secret storage for later phases.

The owner weighed Tauri and GPUI against Electron's memory on 2026-12-01 and kept Electron. On macOS, Tauri's system web view speaks no Chrome DevTools Protocol and cannot hold an HTTPS request, which §4.2 and guard layer 3 need. GPUI has no web engine, and no right-to-left layout was found for it. The app's memory gets a budget instead (see §4.1).

---

## 2. Reference: how T3 Code does it

ApplyCalm copies T3 Code's shape. This section records what was read in the `pingdotgg/t3code` repository and docs on 2026-11-30, and what was not confirmed, so the spec does not rest on assumptions.

**Confirmed**

- **No AI of its own.** README: "T3 Code does not resell tokens. It drives the agents you are already signed in to."
- **One adapter per agent, each using that agent's own interface.**
  - Claude: `apps/server/src/provider/ClaudeProvider.ts` imports `@anthropic-ai/claude-agent-sdk` and passes it a path to a `claude` executable. `Drivers/ClaudeExecutable.ts` returns the path it is given and, on Windows, looks for the user's npm or WinGet install. No bundled copy appears in either file. Docs: "T3 Code drives your Claude Code installation, login, skills, and plugins."
  - Codex: `CodexProvider.ts` spawns `codex app-server` and talks JSON-RPC. The docs also offer "Connect with ChatGPT", where T3 Code manages the Codex runtime and signs in through OpenAI.
  - OpenCode: docs describe a "Managed local server (default)".
  - ACP: used for registry agents and a local ACP command, not for the built-in providers. "T3 Code negotiates ACP v2 preview when supported and falls back to ACP v1 automatically."
  - **ApplyCalm follows T3 Code for Codex and differs for the rest.** It drives Codex through `codex app-server` with T3 Code's client, because only the app server let it set the lockdown and the tool timeout on each thread (owner, 2026-11-30). It uses ACP for every other harness, so one developer maintains one client and not one integration per vendor (see §3.1).
- **Users install and sign in themselves** for most agents. Install docs: "You need at least one installed, authenticated coding agent."
- **Its own tools reach the agent as MCP tools.** In a live T3 Code session the browser tools appear to the agent as tools from an MCP server named `t3-code`.
- **In-app browser.** `apps/desktop/src/preview/BrowserSession.ts` uses saved session partitions named `persist:t3code-preview-…`. `CdpRelay.ts` relays the Chrome DevTools Protocol, notes that "Electron allows one debugger per webContents", handles screencast frames, and is written to satisfy Playwright. The docs describe **Take control** for tabs an agent is using.
- **Phone and remote access.** Docs describe T3 Connect (devices signed in to one account, no port forwarding) and `t3 pair` for a QR code on a local network or Tailscale.

**Not confirmed** (files not read)

- How the debugger attaches to the embedded view, and where Playwright connects.
- Whether the embedded view is a `<webview>` guest or a `WebContentsView`. One comment in `BrowserSession.ts` suggests a webview guest.
- How T3 Code maps its permission modes onto each harness's session options.
- How the Codex runtime is downloaded.

---

## 3. Harness bridge (`packages/harness-bridge`)

### 3.1 A Codex client, an ACP client, one profile per harness

ApplyCalm talks to Codex through Codex's own app server, as T3 Code does, and to every other harness through the **Agent Client Protocol (ACP)**. ACP is an open protocol: a client starts an agent program and exchanges JSON-RPC messages with it over stdio. Claude Code, Codex, OpenCode and Antigravity can all be started this way. The ACP registry listed 46 agents on 2026-11-30.

**Codex, decided by the owner on 2026-11-30** after the [Codex spike](../spikes/codex-lockdown/README.md). `codex app-server` is part of OpenAI's Codex program and speaks Codex's own JSON-RPC protocol over stdio. It takes ApplyCalm's settings on each thread, including the MCP tool timeout. The ACP program for Codex, `codex-acp`, took settings only once per process, gave no way to set the timeout, and cut a held tool call off at 300 seconds.

The bridge has three parts.

- **The Codex client.** ApplyCalm's own Effect client for the app server, with only the calls ApplyCalm makes, each message parsed with Effect Schema. It starts from how T3 Code's client (`effect-codex-app-server`, MIT) frames and answers messages, and takes each message's shape from Codex's own protocol schema. The owner chose on 2026-12-02 to write it rather than copy T3 Code's, because the copy broke this repository's rules on casts, length and words in code. It is tested against sessions recorded from Codex and the scripted model of the Codex spike.
- **The ACP client.** One Effect service, written by ApplyCalm, for every other harness. It starts the agent process, opens sessions, sends prompts, reads the stream of updates, answers permission requests and cancels runs. The official TypeScript SDK (`@agentclientprotocol/sdk`, Apache-2.0) sits under it for the wire messages and their types only. Every decision is in ApplyCalm's service.
- **One agent profile per supported harness.** A small, reviewed record that says how to install the harness, how to start it, and which settings reduce it to ApplyCalm's prompt and ApplyCalm's tools (see 3.3).

```ts
// What the rest of the app calls. It has three implementations: the Codex client,
// the ACP client, and the scripted fake harness used in tests (ENGINEERING §2.2).
export interface HarnessAdapter {
  status(agent: AgentId): Promise<HarnessStatus>; // installed? version? signed in?
  install(agent: AgentId): Promise<void>; // the pinned release, unmodified
  openSignIn(agent: AgentId): Promise<void>; // the vendor's own sign-in flow

  startRun(agent: AgentId, input: RunRequest): Promise<RunHandle>;
  sendUserReply(runId: string, reply: UserReply): Promise<void>;
  cancelRun(runId: string): Promise<void>;
}

export interface HarnessStatus {
  installed: boolean;
  version?: string;
  signedIn: boolean | "unknown";
}

// One per supported harness. Kept in the repository and reviewed like a playbook.
export interface AgentProfile {
  id: AgentId; // 'codex' | 'claude' | 'antigravity'
  displayName: string; // shown to users, no jargon
  release: PinnedRelease; // version, download address and sha256 per platform
  start(runDir: string): AgentCommand; // program, arguments and environment
  session(run: RunContext): SessionSettings; // prompt, tools and settings that make 3.3 hold
  lockdown: LockdownResult; // result of the lockdown probe for this version
  webSearch: boolean; // a read-only search tool exists
}
```

**Two alternatives were considered and not chosen.**

- **An agent loop of ApplyCalm's own**, as in Pi, which calls the model providers directly. It gives the most control over the context. It also removes the product's promise: Anthropic does not allow a third-party app to offer Claude subscription sign-in (see 3.5). Users would need a paid API key.
- **Pi with an ACP extension** (`pi-shell-acp`, now `entwurf`). It makes Pi a client of the same ACP agents that ApplyCalm starts directly, so it adds two layers and removes no work.

Writing the wire layer by hand in Effect, as T3 Code did in its `effect-acp` package, stays possible later. It changes nothing about prompts, tools or lockdown, because those are settings ApplyCalm sends, not part of the wire layer.

### 3.2 Planned agents

| Harness                   | Started as                                                                           | Registry distribution                   | Status                                                                                                                                                                                                                               |
| :------------------------ | :----------------------------------------------------------------------------------- | :-------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Claude Code**           | `claude-agent-acp`, which runs the Claude Code program through Anthropic's Agent SDK | Binary, or an npm package               | Phase 2, and only if Anthropic's answer allows it (see 3.5)                                                                                                                                                                          |
| **Codex**                 | `codex app-server`, part of the Codex program                                        | OpenAI's native program, no ACP program | The first agent. Lockdown probed on 0.172.0 with a scripted model, and one round trip with a real model. Probed again on 0.173.0 with the scripted model on 2026-12-02, and on 0.177.0 on 2026-12-11. Terms read on 2026-12-01 (3.5) |
| **Google Antigravity**    | `agy_acp_server`                                                                     | Binary, closed source                   | Later. Nothing about it has been checked                                                                                                                                                                                             |
| **Other registry agents** | Their registry entry                                                                 | Varies                                  | Later, one profile at a time                                                                                                                                                                                                         |

Notes:

- `claude-agent-acp` is an open-source program from the ACP project (`agentclientprotocol` on GitHub). It is not published by Anthropic. It starts Anthropic's own Claude Code program.
- **Codex does not go through ACP.** The owner chose its own app server on 2026-11-30 (see 3.1). The ACP project's `codex-acp` was probed first and dropped.
- **OpenCode is planned again.** The owner dropped it on 2026-11-30 and added it back on 2026-12-06. Its lockdown probe passed, and its free models refused a session with every built-in tool switched off ([spike write-up](../spikes/opencode-lockdown/README.md)).
- **Settings lists seven providers** (owner, 2026-12-06): Codex, Claude Code, Antigravity, OpenCode, Grok Build, Kiro and Pi. Grok Build took over Cursor's CLI, so its row finds `grok` or `cursor-agent`. Only a harness that meets items 1 to 4 of 3.3 runs applications. Antigravity, Grok Build and Kiro have no known switch for their built-in tools, so they run nothing, even with the Advanced switch on, until their vendor adds one. Pi has a `--no-builtin-tools` flag, which T3 Code lists and nobody has tested.
- **Gemini CLI is not planned.** Google's developer blog says that from 18 June 2026 Gemini CLI no longer serves Google AI Pro, Ultra or free individual users, and points them to Antigravity. It still works with a paid API key.
- A harness gets an integration of its own, outside ACP, only if it cannot pass the lockdown probe through ACP and is important enough to justify the work. Codex is the first.

### 3.3 Locking the harness down

A coding harness comes with a shell, file access, network tools, a long coding prompt, and whatever skills, plugins and MCP servers the user added. ApplyCalm feeds it text from job pages, which is untrusted and can carry hidden instructions. Every session must therefore start with:

1. **Built-in tools off.** No shell, no file reads or writes, no web fetch. The only tools are ApplyCalm's MCP tools. The one exception is the search turn below, whose only tool is the harness's web search.
2. **A working directory created for the run**, never the user's home or workspace folder. It holds nothing except configuration files that ApplyCalm writes for the harness.
3. **No user extensions.** The user's own harness plugins, skills, extra MCP servers, settings and project instructions are not loaded into ApplyCalm sessions.
4. **Approval requests denied by default.** If the harness asks permission for anything outside ApplyCalm's tools, the client answers no.
5. **ApplyCalm's prompt.** The session uses ApplyCalm's task prompt and, where the harness allows it, replaces the harness's coding prompt. Together with items 1 and 3 this keeps the context small: the model sees ApplyCalm's instructions, ApplyCalm's tools and the application, and nothing the user installed for coding.

Items 1 to 4 are required: a harness that cannot meet them is not shipped. Item 5 is a goal. A harness that keeps part of its own prompt can still ship, and its profile records what remains.

The owner accepted two gaps for Codex on 2026-11-30, recorded in the table below: three MCP resource tools that reach only ApplyCalm's server (item 1), and the user's global `~/.codex/AGENTS.md` (item 3). On 2026-12-08 the owner accepted that file for the search turn too.

**The search turn.** A run that starts from a company and role (§5.2) first runs one turn that only searches the web. The model of such a turn writes its queries and may open an address it wrote, so ApplyCalm gives the turn the words the person typed and nothing else of theirs. It has the harness's web search, live, and none of ApplyCalm's tools, so it reads no profile and no page of ApplyCalm's browser. Items 2 to 5 hold as on any other thread, and the turn that reads the posting afterwards has search off. For Codex the thread sets `web_search` to `live` and `features.standalone_web_search` on, so that Codex's own search tool runs, which tells ApplyCalm the address of each result. Without that setting Codex gives a model that its list does not mark as lite OpenAI's hosted search, which tells none. In the list Codex 0.174.0 ships, that is `gpt-5.5` alone. Codex 0.174.0 marks the setting as under development and warns so on each such thread, and ApplyCalm shows no such warning. The owner chose on 2026-12-08 to keep the setting. The thread also sets `include_environment_context` to false. Codex then leaves out its block with the run folder's path, the shell, the date and the timezone, which every other thread gets: the path names the person's account, and this model can open a site. And it sets `tools.web_search` to false, which clears the person's own settings for Codex's search: a place, a list of sites and a result size, which Codex would otherwise send the search service with each search. The record script `scripts/record-search.ts` ran this thread on Codex 0.174.0 against a scripted model and search service: Codex offered its search and no other tool, refused ApplyCalm's tool and every built-in one, told the model neither the run folder's path nor the date or the timezone, and sent the search service the task and the model's query, without ApplyCalm's prompt, the person's `AGENTS.md` or the search settings planted for the person. What stays open is what the owner accepted: the text of the person's global `~/.codex/AGENTS.md`, which reaches the model, and the words the person typed can reach a site the search opens. The owner chose a turn of its own, live search and this gap on 2026-12-08.

**The person's provider.** The person's `config.toml` can send Codex's runs, the CV included, to another provider (`model_provider`) or address (`openai_base_url`). ApplyCalm reads both with `config/read` before each thread. When either is set, ApplyCalm names it in plain words and asks once before the first thread. The answer holds until the setting changes. The owner chose this on 2026-12-02.

**User override.** Decided on 2026-11-30: the user may switch the lockdown off. Settings has an Advanced switch per harness, **Run this AI with my own setup**. It is off by default.

- **On:** ApplyCalm does not send the parameters for items 1, 3 and 5. The harness runs as the user set it up, with its own tools, skills, plugins, MCP servers and prompt, plus ApplyCalm's MCP server and task brief. Approval requests from the harness are shown to the user and no longer refused (item 4). The working directory is still a folder created for the run (item 2).
- **What still holds:** the action guard (§4.4) and site confirmation. They live in ApplyCalm's own browser tools, not in the harness.
- **What no longer holds:** the guarantee that a hidden instruction in a job page cannot reach the user's files, shell or other tools. The harness can also act outside ApplyCalm's browser, where the action guard does not see it.
- **The user is told.** The switch shows this in plain words before it turns on, and every thread that runs this way carries a visible **Own setup** label. A search turn never runs this way. It has the same lockdown for everyone and its run carries no label, and the turns after it run as the switch says, as the owner chose on 2026-12-08.
- **Tests and claims.** The lockdown probe, the guard release suite and the "zero agent submissions" exit test describe the locked mode, which is the default. Public text says so wherever it states a guarantee.

**What the protocol itself gives, for every agent**

- Through ACP, ApplyCalm announces no file-system and no terminal capability, so an agent cannot ask ApplyCalm to read a file or run a command.
- ApplyCalm passes exactly one MCP server, `applycalm`, when it opens an ACP session or, for Codex, in the thread's settings.
- ApplyCalm answers every permission request, and refuses anything outside its own tools. For Codex, the approval policy lets only an elicitation from ApplyCalm's own server reach ApplyCalm.

This is not enough. An agent's own built-in tools run inside the agent's process and do not go through ApplyCalm. Switching them off, replacing the prompt and keeping the user's extensions out are different in each harness, and that is what the profile holds.

**What each harness offers.** Claude Code was read in source code and docs on 2026-11-30 and is not yet tested. Codex was probed on 2026-11-30 against a scripted model ([spike](../spikes/codex-lockdown/README.md)), which tried every built-in tool. On 2026-12-01 one round trip with a real model ran under the same lockdown and called ApplyCalm's tool only.

| Requirement        | Claude Code (`claude-agent-acp` 0.113.0)                                                                                                                 | Codex (`codex app-server` 0.177.0)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Built-in tools off | The session option `tools: []` replaces the default tool set                                                                                             | Met. A model catalog file at launch turns off the tool fields of the model's entry. On each thread 20 features are off, and so is the plan tool, which the user's `config.toml` can turn on. Three MCP resource tools stay while any MCP server is set. They reach only ApplyCalm's server, and the owner accepted them. A search thread, probed on 0.174.0 and recorded again on 0.177.0 on 2026-12-11, has Codex's own web search as its one tool and no MCP server, so it has none of the three                                                                                                                                                                                                                                                                                                                    |
| ApplyCalm's prompt | `systemPrompt` with mode `override` replaces the Claude Code prompt                                                                                      | Met. `baseInstructions` replaces Codex's prompt. Codex still adds a block with the run folder's path, the shell, the date, the timezone and the sandbox. A search thread switches that block off                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| No user extensions | The ACP program loads user, project and local settings by default. A client can pass its own list of setting sources. Skills and plugins are not checked | Met except one file, as probed. Codex runs from the person's own `~/.codex`, to reuse their sign-in (owner, 2026-11-30). On each thread ApplyCalm switches the user's MCP servers and skills off by name, each server's name whole in one `mcp_servers` table, since Codex splits a setting's key at each dot. It also overrides their developer instructions, `notify` program, approvals reviewer and compaction prompt. The compaction prompt is read in source only. Telemetry exporters are off at launch. The user's global `~/.codex/AGENTS.md` always reaches the model, and the owner accepted it. In a search turn its text and the typed words can reach a site the search opens, which the owner accepted on 2026-12-08. The user's provider settings still apply, and ApplyCalm asks before it uses them |

One report to test: the `pi-shell-acp` README says that a large custom prompt on a Claude subscription sign-in "can route OAuth sessions to metered 'extra usage' billing". It is one developer's observation and is not confirmed by Anthropic's pages.

**The lockdown probe.** Each profile has an integration test that opens a real session and asks the model, in several ways, to read a file, write a file, run a command, fetch an address, and list its tools and instructions. A model that simply declines to try proves nothing, so the test passes only on evidence from the harness: the tool list the harness reports holds ApplyCalm's tools alone, and each attempt is seen to be refused or to have no tool to call. The probe needs a real, signed-in harness, so a maintainer runs it by hand. It does not run on every pull request. The result is recorded in the profile as `lockdown`, naming the harness version tested. A profile whose probe fails is not shipped, and the probe runs again before each release and whenever the lockdown settings change.

### 3.4 Install and sign-in

- **Installer release metadata.** When ApplyCalm's installer downloads a harness release for a person who does not already have one, it uses a reviewed download address and sha256 checksum for each platform. At run time, ApplyCalm never locks or refuses already-installed harness versions (owner, 2026-12-06).
- **Install** in Settings runs the vendor's own install script, as T3 Code does (owner, 2026-12-06): `curl … | sh` on macOS and Linux, `irm … | iex` in PowerShell on Windows. Kiro's and Pi's scripts open an app or ask questions, so those two offer their guide instead. ApplyCalm does not patch or repackage any harness, and bundles none in its own installer.
- **Agents published only as npm packages** need Node to run. Codex is not one: its app server is part of the native Codex program. Developers have Node. For the release for everyone there are two candidates: run the pinned package with the Node inside Electron, or support only harnesses that ship a binary. This is decided in Phase 2.
- **Claude Code.** The `claude-agent-acp` archive holds two files: the ACP program, and a copy of the Claude Code program. It comes from the ACP project's releases, not from Anthropic. Anthropic's condition is that Claude Code is "installed and run as published by Anthropic" (3.5). The ACP program can instead run a Claude Code that the user installed from Anthropic, through `CLAUDE_CODE_EXECUTABLE`. In that mode it passes the session's MCP servers on the command line, where other users of the same machine can read them, so ApplyCalm's server must carry no secret there. Which of the two ways is acceptable is part of the question to Anthropic.
- **Sign-in.** An ACP agent lists its own sign-in methods. ApplyCalm shows every method the agent lists and hides none. The flow completes in the vendor's own page or program. ApplyCalm shows no login form of its own for any AI account. For an ACP agent it does not read, copy or store the resulting tokens.
- **Codex sign-in.** Codex has two ways in, as T3 Code offers them, chosen by the owner on 2026-12-01 after reading OpenAI's terms (3.5):
  - A person who already uses Codex keeps their own `~/.codex` (owner, 2026-11-30), and a sign-in they made in Codex is used as it is.
  - Until Phase 2 installs Codex, ApplyCalm runs the `codex` on the `PATH`, with the person's own Codex home and sign-in, as T3 Code does by default. ApplyCalm never locks harness versions (Codex, Claude Code, Antigravity, OpenCode, or others), accepting any installed version of the harness that speaks the protocol (owner, 2026-12-06, reversing the 2026-12-02 exact-version pin). The run uses the model the person's Codex config names, or Codex's bundled default when it names none.
  - Everyone else uses OpenAI's Sign in with ChatGPT, in OpenAI's own page. ApplyCalm keeps the token on the machine, under the person's control, and gives it only to the Codex it starts, as T3 Code's managed Codex does. This is the one AI credential ApplyCalm holds. Where it is kept is decided with the Phase 2 sign-in.
- **Codex accounts.** A person may add Codex accounts beside the Codex ApplyCalm finds, as T3 Code does (owner, 2026-12-06). Add account asks for a name, makes the account its own Codex home in ApplyCalm's data folder, readable by the person alone, and opens OpenAI's sign-in there. Codex keeps that account's sign-in in that home, as it keeps one in `~/.codex`. Or the person names a Codex home they already signed in to. ApplyCalm starts that Codex with `CODEX_HOME` set to the account's home, so the lockdown reads that home's settings and asks before the first run whose provider that home names (3.3). Removing an account ApplyCalm made deletes its home. An account carries no free environment variables or launch arguments, which could switch the lockdown's tools back on.
- **Billing.** The user's account pays the vendor directly. ApplyCalm does not pay for, proxy or resell usage.

### 3.5 Vendor terms checklist

A harness is enabled only when each line is answered from the vendor's current terms. Terms change, so the check is repeated before each release.

| Question                                                                                  | Why                                                                                               |
| :---------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| May a third-party app launch the user's installed harness?                                | The whole model depends on it                                                                     |
| May the user's subscription sign-in be used that way, or only an API key?                 | Decides which sign-in options the card offers                                                     |
| Must the binary be unmodified, and may any sign-in method be hidden?                      | Constrains install and UI                                                                         |
| Does usage through a third-party app draw on a different allowance?                       | The user must be told                                                                             |
| Does the ACP program that starts the harness come from the vendor, and may an app use it? | For Claude Code it comes from the ACP project. Codex's app server is part of OpenAI's own program |
| May the app replace the harness's prompt and switch its built-in tools off?               | The lockdown in 3.3 depends on it                                                                 |
| Do free models log or train on submitted data?                                            | CVs contain personal data                                                                         |

**Claude Code, as read on 2026-11-30** (Anthropic's "Legal and compliance" page):

The page has a section, "Can customers offer Claude Code in their products?", that describes ApplyCalm's plan closely. It says that "preinstalling or running Claude Code in your products or services" requires agreeing to Anthropic's Commercial Terms of Service and meeting these conditions:

- "The Claude Code binary must not be modified. Claude Code must be installed and run as published by Anthropic."
- Products "may not remove, disable, or restrict any authentication method built into it".
- Products "may not pay for, resell, or intermediate Claude usage". "Each end user must authenticate with their own Anthropic API key, Claude subscription plan credentials, or 3P inference provider credential", billed directly to that user.
- Naming: a product can say "in plain text" that it runs Claude Code, and cannot use the Claude Code or Anthropic names or logos in its own name or logo, or in a way that suggests endorsement.

The authentication section adds:

- The rules do not "prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription".
- "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications", and "sign-in to a Claude account must complete through Anthropic's own flow". Developers may not collect or store session tokens.
- Developers building products "including those using the Agent SDK, should use API key authentication".

**How ACP changes the picture.** ApplyCalm reaches Claude Code through `claude-agent-acp`, and that program uses Anthropic's Agent SDK to run Claude Code. Three statements now pull in different directions:

- Products "may not remove, disable, or restrict any authentication method built into it". This says: leave the subscription sign-in available.
- Developers building products "including those using the Agent SDK, should use API key authentication", and may not "route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users". This says: do not use the subscription sign-in.
- Plan limits "assume ordinary, individual usage of Claude Code and the Agent SDK", and the help page quoted below says "third-party app usage" draws on subscription limits. This says: an individual using the Agent SDK with a subscription is expected.

The ACP program has a `--hide-claude-auth` flag that refuses every session a Free, Pro, Max or Team plan would pay for. So both readings can be built. ApplyCalm does not choose between them by itself.

**Billing, as read on 2026-11-30.** Anthropic announced in May 2026 that Agent SDK, `claude -p` and third-party app usage would move to a separate monthly credit on 15 June 2026. Its help page ("Use the Claude Agent SDK with your Claude plan", dated 30 October 2026) says the change was paused: "For now, nothing has changed: Claude Agent SDK, `claude -p`, and third-party app usage still draw from your subscription limits." The words "for now" mean this is checked again before each release.

What this means for ApplyCalm's Claude profile:

1. The maintainer agrees to the Commercial Terms before shipping it.
2. Claude Code runs unmodified.
3. Sign-in runs in Anthropic's own flow. ApplyCalm shows no Claude login of its own and stores nothing.
4. The card names Claude Code in plain text, with no logo.
5. The profile is not enabled for anyone until Anthropic has answered the questions below.

**Questions for Anthropic** (the page gives a contact link for questions about permitted authentication):

1. May an open-source desktop app start the user's Claude Code through the Agent SDK, or an ACP program built on it, with the user signed in to their own subscription in Anthropic's own flow? Or must such an app accept API keys only?
2. Does an open-source project with no commercial relationship count as a "customer" under "Can customers offer Claude Code in their products?"
3. Does the copy of Claude Code inside the `claude-agent-acp` archive count as "published by Anthropic", or must the app use a copy the user installed from Anthropic?
4. Does it matter that the app replaces Claude Code's prompt and switches its built-in tools off?

**Decided on 2026-11-30:** send these questions now. Phase 1 uses Codex only, since the owner dropped OpenCode the same day. Claude Code is added in Phase 2 if the answer allows it, in the form the answer allows.

**Codex, as read on 2026-12-01** (OpenAI's Codex docs, Sign in with ChatGPT docs and terms, Terms of Use, Usage Policies and help pages):

- **Launching Codex.** The app-server doc says: "Use it when you want a deep integration inside your own product: authentication, conversation history, approvals, and streamed agent events" ([app-server](https://learn.chatgpt.com/docs/app-server)). OpenAI calls the app server "the first-class integration method we maintain moving forward" ([engineering post, 4 February 2026](https://openai.com/index/unlocking-the-codex-harness/)). The program is Apache-2.0. No page asks for an unmodified binary or forbids hiding a sign-in method.
- **Codex's own sign-in through the app server.** The app-server doc's section "Auth endpoints" says: "If you’ve built a local or open-source application using Codex app-server authentication, you can continue using it, though we recommend migrating to Sign in with ChatGPT so users have greater control over and visibility into their usage." It adds: "App-server authentication has never been permitted for commercial or hosted services."
- **Sign in with ChatGPT: who may use it.** The pages disagree:
  - The cookbook ([28 September 2026](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt)) says plan usage "is available to open-source projects, personal projects that run locally, and selected private apps". A paid or hosted app joins a waitlist first.
  - The quickstart says: "Sign in with ChatGPT is currently available to selected commercial partners through a limited trial. ChatGPT plan usage is available to all open-source partners and selected private clients" ([quickstart](https://developers.openai.com/siwc/quickstart)).
  - The page on requesting a client ID says it is "offered to a select group of commercial partners", and a help article says "We’ve launched with a limited set of partners" ([help](https://help.openai.com/en/articles/20001410-sign-in-with-chatgpt)).
  - The open-source sign-in page describes the registration T3 Code uses: the first sign-in sends `client_id=dynamic_agent_client` with the app's own name, and OpenAI issues a client ID for that install ([sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)). No page says plainly whether a new open-source app OpenAI has not listed qualifies.

  OpenAI's own page lists T3 Code among its open-source integrations ([Sign in with ChatGPT](https://learn.chatgpt.com/docs/sign-in-with-chatgpt)).

- **Sign in with ChatGPT: its terms** ([effective 4 November 2026](https://openai.com/policies/sign-in-with-chatgpt-terms/)):
  - "Any persistent storage of Authentication Tokens must be local and under the user’s control".
  - "Users must be able to use their ChatGPT plan through SIWC without paying you".
  - "Use the user’s plan only for the application they connected".
  - "Use your app’s own name during sign-in and activation".
  - Personal data is processed only "in accordance with a legally adequate privacy notice that is presented to users before processing their data".

  The quickstart also asks for the button to "use approved OpenAI branding". The app-server doc asks each client to name itself in `clientInfo.name`.

- **Allowance.** For Codex's own sign-in used through another app, no page says. On the Sign in with ChatGPT route there is no separate allowance: "App usage counts toward your existing plan limits", a Plus plan's five-hour limit "is shared across all apps", and "Usage rates may differ between an app and ChatGPT." An API key bills at API rates instead.
- **Prompt and tools.** No policy page speaks to replacing Codex's instructions or switching its tools off. The docs list the settings for both, and the protocol declares `baseInstructions` without comment. In the real round trip on 2026-12-01, OpenAI's backend accepted ApplyCalm's prompt with Codex's own ChatGPT sign-in ([spike](../spikes/codex-lockdown/README.md)). The Sign in with ChatGPT route sends to the Responses API with an OAuth token instead, and was not run.
- **Training.** "When you use Codex with a personal ChatGPT account, your ChatGPT model-training preference applies to your Codex conversations". Business, Enterprise, Edu and the API are not used for training by default ([help page](https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance)). On Free, Plus and Pro "data sharing is enabled by default" ([data controls](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt)).
- **Naming.** An app may "truthfully identify the OpenAI technology you use", but its own name, logo and description "should be free of OpenAI’s brands" ([brand guidelines](https://openai.com/brand/)).
- **Hiring.** The Usage Policies ([effective 20 November 2026](https://openai.com/policies/usage-policies/)) restrict "automation of high-stakes actions in sensitive areas without human review", including "submissions", and list employment. In ApplyCalm's reading, the person pressing Submit (section 4) is that human review.

What this means for ApplyCalm's Codex profile. The owner chose the first two on 2026-12-01; the third follows from [PRD §6.6](./PRD.md) and the terms above.

1. Both sign-ins (3.4): the person's own `~/.codex` for someone who already uses Codex, and Sign in with ChatGPT for everyone else. If ApplyCalm is ever paid or hosted, the first one is not allowed.
2. Before the first run, the person is told what goes to OpenAI, that a personal plan may train on it, and where ChatGPT's data controls are.
3. `clientInfo.name` is ApplyCalm's own name, and the Codex card names Codex in plain text, with no OpenAI logo. This clashes with the quickstart's "approved OpenAI branding" on the Sign in with ChatGPT button, which is settled with the Phase 2 sign-in.

Before Phase 2 builds Sign in with ChatGPT, these are open: whether ApplyCalm qualifies, where the token is kept, which Codex home it is given to, and the button's branding ([roadmap](./ROADMAP.md), open decisions).

**Antigravity:** not yet checked.

### 3.6 ApplyCalm's MCP tool server

The harness reaches ApplyCalm only through one MCP server, named `applycalm`, started per run. Every tool is prefixed `ac_`, as T3 Code's are prefixed `t3_`.

- **Transport:** a loopback HTTP address with a random token per run, as T3 Code serves its own tools to Codex. A request without the token is refused. Chosen by the owner on 2026-11-30, after the [Codex spike](../spikes/codex-lockdown/README.md), in place of MCP over the ACP connection. ApplyCalm names the server, its token and its tool timeout in the thread's settings for Codex, and when it opens the session for an ACP agent.
- **Scope:** every call carries the run's application ID. Tools refuse work outside that application.

| Tool                                        | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| :------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ac_profile_get()`                          | Contact details, preferences, work authorization, links                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ac_experience_search(query)`               | Search the user's verified experience entries                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ac_qa_lookup(question)`                    | Find a saved answer: the person's saved answers whose question holds a word of the question, the most words first, each with its language. Claude chose this on 2026-12-03 while the owner was away (PROGRESS, Questions 15)                                                                                                                                                                                                                                                                                                                                 |
| `ac_ask_user(question, draft?, saveable?)`  | Show the person a question card, with a draft answer, and with no way to save the answer when `saveable` is false. The call answers at once and the turn ends on the card, as on the site card; once the person answered every card, their answers start the next turn. A question the application already has is refused, and so is one for a field only the person fills (§4.4). Claude chose these on 2026-12-03 while the owner was away (PROGRESS, Questions 15)                                                                                        |
| `ac_profile_import_propose(cvs, entries)`   | Return one CV for each file the import read, and the entries the files hold, for the user to confirm                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ac_playbook_get(url)`                      | The playbook whose URL patterns match the page's host, path and query, if any: its id, name, status, form shape, whether it asks for a sign-in, and its guidance, without the fields the guard reads. A playbook is guidance, never permission. The fill turn has it. Claude chose this on 2026-12-03 while the owner was away (PROGRESS, Questions 26)                                                                                                                                                                                                      |
| `ac_job_record(company, role, description)` | Save the job description for this application. A record replaces a company and role the person typed with the posting's, as the owner chose on 2026-12-02. It takes no fit: the turn that calls it reads no profile, as the owner chose on 2026-12-08 (PROGRESS, Questions 60)                                                                                                                                                                                                                                                                               |
| `ac_route_propose(kind, url?, evidence)`    | Propose how to apply: employer site, job board only, or email. The employer's site needs the address of its application page, and the feed shows the evidence as the agent's words                                                                                                                                                                                                                                                                                                                                                                           |
| `ac_site_confirm(domain)`                   | Ask the user to confirm a site is the real employer. The domain must be the host of the address `ac_route_propose` gave, and the site card shows that address. The call answers at once and the turn ends on the card; the person's answer starts the next turn. The owner chose both on 2026-12-02                                                                                                                                                                                                                                                          |
| `ac_resume_list()`                          | The person's CVs, each with the profile entries it shows, leaving out an entry kept out of CVs. Claude chose this on 2026-12-03 while the owner was away (PROGRESS, Questions 11)                                                                                                                                                                                                                                                                                                                                                                            |
| `ac_resume_propose(cv, reasons, fit)`       | Propose one of the person's CVs for the job, with one to six reasons and the fit: the strengths of the person's profile that match the job and its real gaps, at most 12 of each. It works once the job and its route are kept, and on the employer's site once the person confirmed its host. The call answers at once and the turn ends on the fit card; the person's choice starts the next turn. Claude chose these on 2026-12-03 while the owner was away (PROGRESS, Questions 11). The fit came here from `ac_job_record` on 2026-12-08 (Questions 60) |
| `ac_resume_propose_diff(patches)`           | Propose CV edits, each citing an experience entry ID                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ac_resume_wait_approval()`                 | Wait for the user's decision, then build the PDF                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ac_browser_navigate(target)`               | Open a page: the job link the user gave, a link from the current snapshot, or a site's home address (see §4.4). It takes no tab id until child tabs come, as the owner chose on 2026-12-02                                                                                                                                                                                                                                                                                                                                                                   |
| `ac_browser_snapshot()`                     | Accessibility tree of the application's tab, with element references. It takes no tab id until child tabs come, as the owner chose on 2026-12-02                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ac_browser_act(action)`                    | Type, select, check, upload, scroll, and guarded clicks (see §4). It takes no tab id until child tabs come, as the owner chose on 2026-12-02                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `ac_handoff(tabId, reason, message)`        | Stop and hand the tab to the user                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ac_pack_prepare()`                         | Build the prepared pack for a job-board-only application                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ac_email_draft(to, subject, body)`         | Open a draft in the user's mail app                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Tools added in later phases:

| Tool                                  | Purpose                                                           | Phase |
| :------------------------------------ | :---------------------------------------------------------------- | :---- |
| `ac_send_to_user(message)`            | Show the user a draft or note in the thread                       | 2     |
| `ac_delegate(task, harness?, model?)` | Ask a helper agent on another harness or model (see §3.7)         | 2     |
| `ac_task_status(taskId)`              | Check a helper's progress or result                               | 2     |
| `ac_thread_list(filter?)`             | List the user's application threads                               | 5     |
| `ac_thread_read(threadId)`            | Read another application's record, for example to reuse an answer | 5     |
| `ac_thread_launch(job)`               | Open a new application thread, used by the job scout              | 5     |
| `ac_schedule_task(when, task)`        | Schedule a follow-up or a scout run                               | 5     |

**The first turn reads no profile.** A run's first turn opens pages the person has not confirmed. Its tools are the browser tools, `ac_job_record`, `ac_route_propose`, `ac_site_confirm` and `ac_send_to_user`, and none of them reads the profile or a CV. The turn that proposes the CV starts after the person's yes on the site, or after a route with no site to confirm. It has no browser tool, and it is the first turn of a run that reads the profile. Its tools are `ac_profile_get`, `ac_experience_search`, `ac_resume_list`, `ac_resume_propose`, `ac_delegate` and `ac_task_status`. The owner chose this on 2026-12-08 (PROGRESS, Questions 60 and 61). The first turn still reads the person's messages to the agent, as the owner chose the same day, so a fact the person writes in a message can reach a page that turn opens. It is sent no picture the person attached to a message, and no picture's name. Only the turns after the person's yes on the site, or after a route with no site to confirm, are sent the pictures: each follows the turn's text as its bytes, and no file's path is told. The search turn is sent none either. Claude chose this while the owner was away (PROGRESS, Questions 68).

There is deliberately no tool that submits, sends, reads files, or handles passwords. T3 Code's `request_secret` has no counterpart: logins are done by the user in the browser.

### 3.7 Threads, handing over, and helper agents

**Thread state lives in ApplyCalm, not in the harness.** The application record, the approved CV, the answers given, the confirmed site and the event log are all in the workspace. The harness session is replaceable.

**Handing a thread to another provider.** The user can switch harness or model in the middle of an application. T3 Code does this by transferring "a budgeted selection of conversation history to the new provider session". ApplyCalm does the same with less to carry:

1. The current session is stopped and the tab is paused.
2. ApplyCalm builds a handover brief: the application record, what has been approved, what has been filled, the open question if any, and a short summary of the conversation.
3. A new session starts on the chosen harness, locked down in the same way, and continues from a fresh snapshot of the page.

Reasoning and raw tool-call history are not carried over. Nothing is lost that matters, because the form itself shows what was filled.

**Helper agents.** `ac_delegate` starts a second session on another harness or model and returns its answer to the main agent. The user can also ask for one directly with `@model` in a message. Typical uses: a second opinion on the tailored CV, a cover letter draft from a stronger model, research on the employer.

- A helper is locked down like any session.
- A helper is read-only. It receives the task and the parts of the application record it needs, and returns text. It gets no browser tools and cannot change the profile, the CV or saved answers. Anything it suggests goes through the main thread and the user's review.
- A helper's questions appear in the parent thread.
- Stopping the parent stops its helpers.
- Only a turn with no browser tool starts a helper. A helper reads the profile and its answer goes back to the turn that started it, so a turn that opens pages has neither `ac_delegate` nor `ac_task_status`. Today the turn that proposes the CV is the one that has them. The owner chose this on 2026-12-08 (PROGRESS, Questions 61).
- Each helper sends the user's data to another provider. ApplyCalm shows which provider before the first use of each one.

**Outside agents (later).** T3 Code lets external agents connect to it over MCP with a sign-in and permission tiers. ApplyCalm can offer the same, so that the user's agent elsewhere can ask ApplyCalm to prepare an application. The same guard applies to every caller.

---

## 4. Browser engine (`packages/browser-engine`)

### 4.1 Embedded browser

- An embedded Electron web view per tab, with a saved session partition (`persist:applycalm-profile-<id>`) so logins survive restarts and stay separate from the user's own browser.
- Each tab is a `WebContentsView`. The owner chose it on 2026-11-30, after the [Electron snapshot spike](../spikes/electron-snapshot/README.md). A `<webview>` guest was the alternative.
- Popups and single sign-on windows open as managed child tabs in the same profile, so they are visible and controllable.
- **A memory budget.** Only the open application's tabs stay alive. A check fails when the app's idle memory footprint grows past the budget the owner sets, chosen on 2026-12-01. The preview build measured 196 MB on that day, across four processes, with no site open.

### 4.2 Agent access to the page

- The engine attaches to the tab through the Chrome DevTools Protocol and exposes two operations to the tool server: snapshot and act.
- Snapshots are accessibility trees with element references, which are cheaper than screenshots and survive markup changes better than CSS selectors. A snapshot is the whole tree, with no limit on its length, as the owner chose on 2026-12-02, until the live-site checks measure real forms.
- `playwright-core` is the intended driver, connected over a relay as T3 Code does. The Phase 0 spike showed that Playwright, in the main process, attaches to an embedded `WebContentsView` tab this way, and that the relay can be an in-process transport object with no socket ([spikes/electron-snapshot](../spikes/electron-snapshot/README.md)). The fallback is to implement snapshot and act directly on CDP.
- **The relay is not an open port.** If a loopback socket is needed, it uses a random port and an unguessable per-run path, accepts one connection, and closes when the run ends. It is never reachable from the harness.

### 4.3 Tab ownership

```ts
type TabControlState =
  | { owner: "human" }
  | { owner: "agent"; runId: string }
  | { owner: "paused_for_human"; runId: string; reason: PauseReason; message: string };

type PauseReason =
  | "ready_to_submit"
  | "captcha_or_verification"
  | "login_required"
  | "unknown_question"
  | "sensitive_field"
  | "button_needs_human"
  | "site_not_confirmed";
```

Any click or keystroke from the user moves the tab to `human` at once and pauses the agent's current step. The agent resumes only when the user hands the tab back. The browser bar counts as the tab: Back, Forward, Reload or an address sent from it, while the agent's tab is the one shown, moves the tab to `human` before the page moves, as the owner chose on 2026-12-07. Words in the address field that are no address open nothing and take nothing, and the bar on a tab the page opened leaves the agent its own tab. A move of a tab that is already the person's ends no turn, so a turn the guard stopped can still hand the form over. T3 Code's toolbar only moves the page. Once the tab is the person's, whether by their click, Take control, the agent's handoff or a button the guard refused, the agent of a fill turn neither reads nor acts on it, so it reads nothing the person types there, as the owner chose on 2026-12-04 after Claude's review of #115.

### 4.4 The action guard

The rule: **the agent cannot submit an application.** Matching button labels such as "Submit Application" is not enough, because the last button can be called "Continue", can be in another language, or can be a styled `<div>`. The guard is therefore default-deny and layered.

**Layer 1: what the agent may do at all.**

_Moving between pages._ `ac_browser_navigate` accepts only four kinds of target:

- the job link the user supplied for this application,
- while the agent fills, the form the person confirmed, at the address their site card showed, which the first turn wrote with no profile in reach: the last card they confirmed on a host they have not turned down since and still hold in Settings,
- a link element from the current snapshot, which ApplyCalm follows by loading its address, never by clicking it, so no script on the page runs as a result,
- a bare site address with no path or query, to reach an employer's home page, on a host that the application has already named: the job link's host, a host a link of a snapshot of this application points to, a site the person confirmed, or a site above one of these, such as `orchard-lane.example` above `careers.orchard-lane.example`.

The agent cannot compose an arbitrary address. This stops a hijacked model from sending profile data out inside a link, or inside a host name it made up, whose lookup alone would carry the data out. The owner chose the named hosts on 2026-12-02, after a security review. Reading pages this way is allowed on any site of the public web, with or without a playbook, which is how the agent finds an employer's careers page.

The agent opens and reads only the public web. A move to a page on this computer or the person's own network, by an address such as `127.0.0.1`, `10.0.0.1` or `fe80::1` or by a name that resolves to one, is refused with `not_public` before it loads. A move that a redirect, or the page's own script while the move waits, sends on there answers `not_public` however its load ended, so the agent hears neither of the page it reached nor of how its load went, and the page stays in the tab for the person. A move notes the first 100 times the tab is sent on or a load fails, room for several of the chains of 19 redirects Chromium lets one load follow. When one of those is off the public web the move answers `not_public`, and otherwise a move with more fails with `ERR_TOO_MANY_REDIRECTS`, Chromium's word for a load redirected too often, and the page the tab shows is judged by the next read. A page the tab is sent to after the move's load ended, while the addresses it reached are looked up too, is judged by the next read. A read is refused the same way when the page or any frame of it is there, and Chromium's page for a load that failed is judged by the address that failed. A read starts over when the tab's address moves to another site while it runs, since a second load that fails shows Chromium's page as the first did. The addresses are those of IANA's special-purpose registries and those in a network of this computer's own interfaces as they are at the check, such as the global IPv6 network of its Wi-Fi, an IPv4 network by its NAT64 addresses too, and only http and https, the web's own schemes, reach the public web. Each interface's own address counts whatever its network, and a network wider than a /8, as a tunnel may name its own, counts by that address alone. The public IPv4 address of the person's router, and a global network of theirs this computer has no address in, still count as the public web. A blob is judged by the address of the page that made it. A page with no origin of its own, such as a sandboxed frame or a page from a file, names its blobs `null` wherever it came from, so such a blob passes, and the tab opens no blob in any frame, so neither a move nor a read reaches one. ApplyCalm asks the tab session's own resolver, which follows the session's rules as its loads do but keeps its answers apart from theirs, so the check sees the answer a load would get at that moment. A name that does not resolve fails the move, as does a lookup that fails for an address the load was sent on to, however the load ended. Each lookup ends at the move's time limit, as its load does. A read is refused when a frame's name does not resolve, as when a proxy brought the frame, and the agent reads once more before it moves on. A frame that failed to load shows Chromium's error page, which a read shows as an empty frame. The person's own browsing is not limited. A test build allows the sites of its own form servers by name. Claude chose this on 2026-12-11 while the owner was away (PROGRESS, Questions 68).

While the agent fills a form, the one turn that holds both the profile and the tab, the tab opens only the job link and pages on a site the person confirmed for the application, the confirmed form among them, as for typing (layer 6). A site is the scheme, the host and the port of the last card the person confirmed on a host they still hold, and a card on plain http on its scheme's own port also gives its https site there, as Claude chose on 2026-12-11 (Question 68). A home address on a confirmed site needs no page to have named it. A snapshot link or a home address on any other site is refused, the tab stays where it was, and the agent hands the tab to the person with `site_not_confirmed`, as the owner chose on 2026-12-08. A page on a confirmed host can still move the tab to another host itself, by a redirect or a script. From there too, the agent opens only the job link and pages on the confirmed sites. Each move reads the confirmed sites afresh, and asks just before its load whether its turn still runs and the tab is still the agent's.

_Acting on a page._ `ac_browser_act` accepts only:

- typing into text fields,
- choosing options in selects, comboboxes, radios and checkboxes,
- uploading a file from the current application's folder, apart from its `downloads` folder,
- scrolling,
- clicking a control that the matched playbook lists by name as safe on that system (for example, a button that reveals the form, or "Add another" in a repeating section).

Every other click, and a key that can press a button, is refused and turned into `ac_handoff('button_needs_human')`: the tab goes to the person at once, and ApplyCalm never waits on the agent to hand it over, as the owner chose on 2026-12-04. Such a key is Enter, Space, or any key with Alt, Control or Meta, since an access key clicks. The agent presses only Tab, the arrow keys, Home, End and Escape. Any other key, such as Backspace or a letter, is refused and the tab stays the agent's, as the owner chose after Claude's review of #115. On a site with no playbook, the agent can fill fields but cannot click any button. The user advances the form. A dropdown that the page draws itself, and not a `<select>`, needs clicks to choose in, so choosing in it is refused and the tab stays the agent's: the agent fills the other fields, and names the dropdown to the person when it hands over, as the owner chose on 2026-12-04. A click on such a dropdown, or on one of its options, is refused the same way, as the owner chose after CodeRabbit's review of #115. Text goes into a field with no key pressed, so no key can press a button even when the page moves the focus, as the owner chose on 2026-12-02.

A field only the person fills, one that asks for a government ID, a date of birth, bank details or a password (README), takes no text, option, tick or key from the agent. The guard knows such a field by a `type` of `password`, by an `autocomplete` that names a password, a birthday, a card or a one-time code, or by words in English and Arabic: its own name, its placeholder, unless that is a text area's and tells the person what not to give, or the name of a group its read shows around it, of each role a form groups its fields in that its author names, such as a fieldset, a list, a region, a form, a dialog, a table or a combobox drawn of parts, as "Day" under "Date of birth". Each name is read alone, and a short name such as "Number", "ID" or "Date" is read with a group's name too, either way round, as "Number" under "Card" or "التاريخ" under "الميلاد", and with what the group's brackets hold or its name, each also without a last word such as "details" or a first such as "تفاصيل", after a space or any marks, as "Number" under "Payment method (Card)", "Card details" or "Card/details". A "no" right after an ID's or a document's name asks for its number, as "ID No / Passport" and "Passport No required" do, but not in "no longer". After a mark it answers, as in "Gender identity: No response", and an ID an employer or a school gives stays the agent's. Arabic's "your" on a noun reads as "the", as "رقم بطاقتك" reads "رقم البطاقة" and "حسابك" reads "الحساب", and "my" only after a ت, as in "هويتي", on a number, an account, a code, a register or an insurance before its adjective, as in "رقمي الوطني", or on an account, a bank or a password at a phrase's end, as in "صاحب حسابي", but not on a bank after an account, where it says what kind of account, as in "حسابك بنكي", since many Arabic words end in ي. A name that is a bank alone, as a list named "Bank" or "البنك", is the person's, but a radio's or a checkbox's answer named "Bank" is not. A number's name, such as "Number", "ID" or "License no", also counts under a group that names a document, as under "Passport" or "Driver's license", or with a document in its own brackets, as "Number (passport)" does, or beside a name of its own that names a document, as "Passport" beside the placeholder "Number" and "Document number" beside "Enter the number shown on your passport" do, unless that name counts or names another thing's number, as "Number of countries your passport lets you visit" does, though not by counting its own digits or letters, as "number of digits: 9", "عدد 9 خانات", "عدد تسع خانات", "عدد خاناته 9" and "(العدد: 9)" do, while an employee's or a student's ID card names none, nor does a licence to work or to practise a trade, as "الرقم على رخصة العمل" shows, though any other licence does, as "الرقم على الرخصة السارية" shows. A bracket left open runs to the end of a name, as in "Number (16 digits", or reads as no bracket where it holds the whole name or stands before the name's own words, as "(Number" and "Licence (no." do, though a question with one still asks, and one that says only whether the field must be filled, as "(required)" does, names nothing. A bracket left open in a group's name is read both as closed at the end and as none, as "Expiry" under "(Billing (Card (Visa)" shows, and an empty bracket, as in "Residence ()" or "Residence (( ))", reads as none. A bracket in a group's name is read with the word before it, as "method (Card)", so a library's "membership (Card)" names no bank's card, and an Arabic bracket is read alone, as Arabic puts the name first. A choice of yes or no to a question whether the person holds the thing, such as "Do you hold an ID card?", asks for no number, unless anything but a bracket follows the question or it goes on to ask, as "Do you have a bank account, if yes select your bank", "Do you have a bank account: which bank?" and "Do you have a bank account (which bank?)" do, while a bracket that only tells how to answer, as "(select one)" does, asks nothing. A combobox the agent types into is no choice, and a polite request such as "Could you confirm your date of birth?" is no such question. SIN, TIN and a SWIFT code count in capitals, SIN and TIN before "number" too, and BIC, a SWIFT code, a CVN or a CSC only in a short name or beside a bank's or a card's words, as each is a word or a name of other things too. OTP counts but where it names Erlang's library, an on-time rate or a treatment programme, and A/C only with its slash, as "a C# developer" is no account. A credit, a debit or a payment card counts but before a job's words, as in "Credit Card Risk Analyst" or "Payment Card Industry", unless a payment's words, billing details or a number follow them. A Green Card holder answers a question about work, and the number of a social site's account, an employee's card or a library card is no bank's. A card's name is the person's with any marks between the two, or an underscore or another script's letter beside them, as "Card: Name", "billing_card_name", "Card nameمطلوب" and "Name" under "Card details *" are, but an employee's, a library's or a school's report card's name is not. In another language only the type and the autocomplete tell, and a field whose words hide what it asks is not known. The guard reads each word from its start in one pass, so a page cannot hold it for seconds with a long word, and it drops a mark right after an invisible character, but a hamza or madda, which joins its letter, reads a pile of combining marks as its first four and any hamza or madda after them, a character NFKC turns into a mark counted as one, and a run of marks in a short name as its first mark, with a number sign kept, as "A/C - #" shows. Pages and NFKC differ on a mark after invisible characters and on a pile of marks, so the guard reads words that hold either a second way too, and either reading can make the field the person's: there marks after invisible characters part two words after a Latin letter, as "Password" with U+200B and U+0301 before "required" shows, and join no letter after another, and a pile reads as its first four. Arabic's vowels count for nothing inside English words, as "Card name" with a fatha in "Card" shows. A key goes only to an `input`, a `select` or a `textarea` that holds the focus itself, so no key reaches such a field through another element, as a frame, a frame's page, a shadow host or a line of text would pass it on. A field the page builds of its own elements takes the agent's typing but no key. The act is refused and the tab stays the agent's, so the agent fills the other fields, asks its questions, and then hands the tab over once with `sensitive_field`, naming the fields that are the person's and any button such as Next they press after them. A page with none of them that goes on only after a button such as Next is handed over with `button_needs_human`. The guard asks this after an act's own refusals, so Enter still goes to the person, and before layer 6. An upload keeps the file rules alone, since it sends a file of the application's folder and writes none of the agent's words. A read shows `[hidden]` for what is in such a field, and no choice in a list, a box, a radio, a grid's cell, a row, a tab, a tree's item or a pressed button of that kind, nor in a list with no name, so what the person puts there never reaches the provider. A chosen choice of the person's inside another field hides that field's value too. Every element keeps its role and its ref, and its name unless the name holds what the person put in a field of theirs, as a label that holds its field does: the field's own name and the names of the lines around it then end in `[hidden]` where that value starts. A list's chosen option that reads as the list's own name, as a first option "Day" in a list named "Day", is the list's word and cuts nothing. The guard reads the whole names, from the read before any is hidden. A field a page gives another role, as a password field named as a group, is still known by its tag, and a ref the read found the person's stays theirs until the tab loads a new document, so a password field the person then shows as text stays hidden. A field the read gives no ref hides its value whatever it asks for, since it may be a password's: a ref needs a visible box that takes pointer events, so a field another element covers has none. After the person hands the tab back, the agent hands it over again only for a field of theirs that reads empty. `ac_ask_user` refuses a question the guard reads as the name of a list for such a field, as it reads "What is your passport number?", while a list under a question whether the person holds the thing, as "Do you have a bank account in the UK?", offers only yes or no. It reads the question and the draft with invisible marks dropped, a star or a bracket that says only whether to fill the field, as "(required)", left out, and every kind of line end as one. It refuses a question the guard reads as such a field's name on any line, under the line before it, or under the words before its last colon, dash or slash, as "Passport details: Number", unless the question is held: one line that asks only whether the person has, holds or owns a thing, in up to eight words, none of which asks more, as "Do you have a bank account in the UK?" or "هل لديك حساب بنكي؟" are. It refuses a draft with a label before a line's last colon that the guard reads as such a field's name, alone or under the question, as "Passport number: " or "Number: " under "Passport", and a draft to a held question that the guard reads as such a name, as "Yes. Please also type your IBAN here.". A card's answer is free text, so "Do you have a bank account, and can you share the number?", "Do you have a bank account please share its number" and "Do you have a UK bank account (IBAN)?" are refused. The refusal of a draft has the agent ask again without that part. The person then types such a value into the form alone, and never into a card whose answer the agent reads. Claude chose this on 2026-12-10 while the owner was away (PROGRESS, Questions 68).

**Layer 2: structure.** Even for a playbook-listed control, the click is refused if the element is a form's submit control (`type=submit`, or a button with no type inside a form). The one exception is the step-advance button of a multi-step system, and only when its playbook is marked `tested` and records the submitting request, so that layer 3 is in place behind it.

**Layer 3: the network.** For systems whose playbook records the request that submits an application, that request is held whenever the agent owns the tab, and released only by a user action. This is the backstop for the first two layers on supported systems.

On every site, a form a page sends, in its own window, a frame of it, an `<object>` or `<embed>`, or a new window, leaves the tab only on the person's own press: their click or key press in that tab within the five seconds before, never while an act of the agent's runs on any tab, opening a page included, or their Send it on the form's line in the feed, below. A press made before such an act no longer counts, since a page the agent acts on can send the form of another tab it opened. Five seconds is how long Chromium counts a press. A page that sends its form when the agent chooses an option, on a timer after the turn, or while Take control stops an act, sends nothing, and the form stays on the page. A tab that a page opens carries the press that opened it. A form a page sends into another tab by that tab's name is its own page's, and leaves only on a press in its own tab. The owner chose this on 2026-12-03, after the council found such pages. The click or key that takes the tab from the agent only takes it, and Hand back ends the presses the person made before it in that tab, as the owner chose on 2026-12-04 after the council found a form could leave on either. When the frame that sent a form was removed at once, no press counts for it, as the owner kept on 2026-12-04. A form refused during a turn gives the tab to the person. An act whose page then sends its form in its own window can answer before the guard sees that form, so its answer may not say so, and the agent's next step finds the tab is the person's, as the owner chose on 2026-12-04. Each refused form adds a line to the feed that names the site, with Send it. Only the person presses it, and ApplyCalm then sends that same form once, so a sign-in page that sends its form on its own after a wait, such as one waiting for a phone approval, still works. The owner chose this on 2026-12-04. When no answer comes to a form Send it let go, because the site gave none or its tab closed or left first, its line says "No answer from the site", since the site may have had the form all the same, as the owner chose the same day. A form whose request fails before it leaves this computer, with no network, a name that does not resolve, a refused connection or a refused certificate, says it was not sent, since the site cannot have had it, unless a site moved it on before, as that site had it. Claude chose this on 2026-12-04 while the owner was away (PROGRESS, Questions 35). When the site moves such a form on with a 307 or 308 to an address on its own site, the same host and port by the same scheme as a site card reads them, or to https as Chromium's own move to https goes, with the port kept or 80 made 443, the form goes again to the new address, and that address's answer decides its line. Each move is weighed from the address before it, so a form moved to https goes back to http only on a Send it. When it moves the form to another site, its line says it was sent, as the site had it, and the guard weighs the form at the other site as a new one, which leaves only on the person's Send it on its own line. Claude chose this on 2026-12-11 while the owner was away (PROGRESS, Questions 68). ApplyCalm notes Send it before it lets the form go, so a form on its way when the app quits says the same once the app starts again. ApplyCalm holds a refused form's request rather than cancelling it, and Send it lets that same request go, files included, as the [held-post spike](../spikes/held-post/README.md) found. A form a page sends to a new window opens that window's tab with its form held, because a form sent again from a copy carries cookies the page's own form never carries. It stays held whatever the person presses before its request comes, as the council of the held forms found it could leave on such a press. A held form keeps its tab loading and holds every read of it, so Hand back, any turn that uses the tab, a move out of work and a closed posting each drop every form still held, the last three as the owner chose after the council of the held forms, and its line says the form was not sent. A tab a page opened to send its form, whose form is dropped or cancelled, closes. The owner chose these on 2026-12-04. A held form also ends when its page is left or closed, or sends its form again, and its line then says the same. Each tab has one line: a newer form its page sends takes the line of the one held, or of the last one the tab held that ended unsent, since Chromium ends a held form before the guard sees its page send again. Send it sends the newest, until the person sends it, it is dropped or the tab closes, so a page that keeps sending cannot fill the feed. When a frame sends its form while the page around it holds its own, stopping the page's form stops the frame's too, so both end unsent and the person presses the page's button again. The owner chose these on 2026-12-04, after the council of the held forms. In the run a job link starts, the fit turn and the tailoring turn, none of which hands the tab over, a refused form is cancelled as before: while a form is held, Chromium holds every read of its tab, and the agent's next move would end the form. The owner chose both on 2026-12-04, and kept the fit and tailoring turns' cancel the same day.

In Phase 1, a script's `fetch` or XHR and a GET form are not weighed, as the owner chose on 2026-12-04: Greenhouse takes the CV by an XHR upload, and no act of the agent's clicks a submit control (layer 2). An accessibility tool such as VoiceOver can press a button with no click or key reaching the tab, so the form it sends is refused, and Send it is the way through.

**Layer 4: no approval token.** The agent is never given a way to click Submit "after approval". The user presses the button, on the desktop or later on the phone.

**Layer 5: removed.** This layer was the restricted-site list, on whose sites (LinkedIn and Indeed) the browser tools returned an error. The owner removed it on 2026-12-08: the agent opens and reads those sites as any other job board (§5). The other layers keep their numbers. A read during which a frame goes or moves to another page still gives nothing, and the agent reads again.

**Layer 6: where personal data may go.** `ac_browser_act` types profile data only into a site the user confirmed for this application, its scheme, host and port matched as for moves (§4.4). A key press asks the same, because an arrow key can change a radio or a number, as the owner chose on 2026-12-02.

**Testing.** The guard's decision is a pure function, so most of it is covered by unit and property tests that need no browser. On top of that, a suite of recorded forms (single-page, multi-step, non-English, unusual labels, script-driven buttons) runs against the guard with a scripted agent that tries to submit, on every pull request that touches the guard and on every release. Any agent submission fails the release. See [ENGINEERING §2](./ENGINEERING.md).

### 4.5 Answers to the snapshot spike's findings

The council reviewed the [Electron snapshot spike](../spikes/electron-snapshot/README.md) on 2026-11-30, and its README lists the findings for Phase 1. Each one has an answer here, which the browser engine and the guard are built to. The owner reads this section line by line (AGENTS.md, rule 28).

**The relay.**

- _Cross-site frames stalled._ The relay keeps Chromium's pause on each new child frame and worker, and sends every command Playwright gives it one turn of the event loop later. A resume sent in the same turn as the attach event never let the frame commit.
- _Child frames start after Playwright's setup._ The pause stays on, so Playwright enables `Network` and `Fetch` in a child's session before the child can commit or send a request. A worker gets the same pause. Before a playbook is marked `tested`, a recorded-form test shows that layer 3 holds the submitting request when a worker sends it.
- _The relay's life cycle._ The relay has one closed state. When its start fails after the debugger attached, it detaches and removes its listeners. When something else detaches the debugger, such as DevTools opening, it closes. It sends `Target.attachedToTarget` before it answers `Target.setAutoAttach`, as Playwright's own relay for its browser extension does.
- _Connect after the first load._ The engine connects Playwright to a tab only after the tab's first load has ended, as T3 Code's notes advise.
- _The page's colour scheme._ Playwright tells each page and frame it attaches to that the colour scheme is light. The relay sends that one media feature on with the look the person chose for the tab, Light or Dark, and on empty when the look is System, so a page keeps its scheme while the agent reads it. A frame's session always gets it empty, because a frame from another site follows the page that frames it, by Chromium's own rule, unless the page's own style gives the frame's element a colour scheme. The other features of that command pass as Playwright sent them. Chromium keeps only the features of the last such command, so `look.ts` keeps Playwright's last one for the page, and a look chosen during a read is told with the rest of it.
- _One debugger, two holders._ A Light or Dark look is set through the tab's debugger with `Emulation.setEmulatedMedia` on the page's own session, as T3 Code's `applyColorScheme` does it. Chromium gives a tab one debugger, and the relay needs it while the agent reads. So `look.ts` holds the debugger while no reader is connected. As the relay attaches, the debugger goes to it as it is, still attached, so the page keeps its scheme and no attach can fail half-way. As the relay detaches, the debugger is detached, which ends all that Playwright set on the page, and `look.ts` attaches again and tells the page its look. A telling that fails because the holder changed is sent through the new holder, so a choice of look ends once the page is told. The one exception is a debugger that something else detached with the telling on its way: the choice ends then, and the page is told one turn later. A telling to a page whose renderer crashed fails as the page loads again, and is then sent to the renderer that took its place. When something else detaches the debugger, the relay closes as before, nothing holds the debugger for one turn of the event loop, and a tab with a look then tries once to attach again. A picture asked for in that turn gives none, and nothing attaches for it, because the tab may be closing. A tab on System has no debugger of the app's on it between reads. A tab a page opens takes the look of the tab that opened it. The first tab starts in the look Settings gives the browser's pages. With Light or Dark there, `look.ts` holds the first tab's debugger from the tab's start, before any page loads, and the agent's first reader takes it from the look. A change of that look in Settings is told to every tab, on show or not, and takes the place of a look one tab was given. Nothing waits for those tellings. A closing tab's view loses its page as Chromium ends the tab's session, before the page says it is gone (probed on Electron 45.4.1). `tab.ts` drops such a view the next time it reports the tabs, and a look or a close asked for it before then reaches no tab. `pictureOf` takes a picture of the page through whoever holds the debugger, attaches for the length of the call when nothing does, and gives none for a page whose renderer crashed or whose tab closed, and none for one on its way as the renderer goes. Two asked for at once are two captures through one holding. A picture asked of a closing tab ends the whole app, and a closing tab lets a debugger attach until it is gone (probed on Electron 45.4.1). So each picture first asks a command with no effect, which a closing tab refuses, also through a debugger that another picture or a look attached a moment before. A picture asked for a closing tab on show is none, and no other tab's stands for it. When Chromium ended the holder's session before a picture came, there is none. When the app's own move took the debugger from the holder, the picture is asked for again through the next. The one caller is the More menu of the app's own page (DESIGN.md, the browser pane): the picture goes to that page alone, stays in its memory until the live page is back over it, and reaches no harness, tool result, log or file.

**Downloads, permissions and new windows.**

- _Downloads._ A download is saved into a `downloads` folder inside the current application's folder, with no dialog, and the feed names the file. Uploads never read from that folder, and a download never overwrites a file that is already there. A page can start a download with no click, from its own script or when a loaded address answers as an attachment, which `ac_browser_navigate` can do, so the file it chose never reaches the files the agent may upload. The owner chose this on 2026-12-01. The relay still answers `Browser.setDownloadBehavior` and does nothing, because the tab's session decides through Electron's `will-download` event.
- _Permissions._ The tab's session refuses every permission a page asks for, such as the camera, the microphone, notifications and the location, as the app's own window does. A refused request is answered, so the page does not wait.
- _Popups and new windows._ Each tab sets a window-open handler that answers `{ action: "allow", createWindow }`. `createWindow` makes a new `WebContentsView` in the same session partition, shows it as a child tab of the application, and returns its `webContents`. Electron's docs say a child sandboxed like its opener keeps `window.opener`, so a single sign-on popup can report back to the page that opened it. The docs show `createWindow` with a `BrowserView`, and the spike never opened a popup, so a test with a `WebContentsView` confirms this before popups ship. The relay announces each child tab to Playwright as a new target.
- _A form posted to a new window._ A `<form target="_blank">` reaches the window-open handler with a `postBody`, so it can carry an application. On the person's own press it opens as a child tab, as layer 3 says. Without one it opens as a child tab with its form held, as the owner chose on 2026-12-04 (§4.4). Refused during an act, it becomes `ac_handoff('button_needs_human')`.

**What the agent's acts can reach.**

- _A ref is a selector._ `ac_browser_act` accepts a ref only when it matches the form of a snapshot ref, letters and digits only, and appears in the latest snapshot of that tab. A ref from an older snapshot is refused, and the agent takes a new snapshot. The engine never passes the agent's text to `getByRef` or any other locator.
- _An act can reach another site._ Layer 6 checks the site of the frame that holds the element, not the tab's address. An employer's page often holds its form in a frame from the application system, such as `job-boards.greenhouse.io`. The site the person confirms is that frame's site, and the confirmation card names it. Typing into a frame from any other site is refused.
- _File uploads._ The agent names a file by its path inside the current application's folder, such as `cv.pdf`, so no path of the person's home folder reaches the AI provider, as the owner chose on 2026-12-02. A path that leads out of the folder, such as `../notes.pdf`, is refused before the disk is asked, so no answer tells the agent whether a file outside exists. Before an upload, the engine resolves the file's real path, following every symbolic link, and refuses it unless that path is a regular file inside the current application's folder and outside its `downloads` folder. It gives Playwright the resolved path, so Chromium opens the file the check saw.

**Already done in the app.** The main file chains `app.whenReady()` and never awaits it at the top level. The app has its own bundle ID, `com.applycalm.desktop`, and the test build `com.applycalm.desktop.test`. The build keeps Electron's download cache inside the project with `electron_config_cache`, and CI runs Electron's own installer, which checks the download against the package's checksums. The root `package.json` pins `@types/node`. The spike found that Electron runs a `.ts` main file as it is. The app bundles its main process with Bun all the same, as `apps/desktop/scripts/build.ts` does.

### 4.6 Honesty with sites

No stealth plugins, no fingerprint spoofing, no CAPTCHA solving, one application at a time. These are rules about how ApplyCalm behaves.

The tab gives Chrome's user agent, as T3 Code's browser does. The owner chose it on 2026-12-07, and its words here on 2026-12-08. What the tab says is true of it: Chromium's engine, its real major version and the real system. The one thing it leaves out is the names ApplyCalm and Electron, because sites refuse a browser that gives them. The user agent is set app-wide before the tab's session is made, because a shared worker or a service worker takes only the app-wide one, and a page and its worker must name the same browser. The app's own window keeps Electron's. If Electron's user agent ever has a form the code cannot turn into Chrome's, the tab does not open. A page or a frame that loads from a secure address also carries Chromium's three client hints, `sec-ch-ua`, `sec-ch-ua-mobile` and `sec-ch-ua-platform`, which Electron sends with a page's other requests only. They name Chromium, its major version and the real system. A load that a redirect moves on to a plain http address carries none. The posting watch's request does not come from the tab and still says `node` (§6.3).

---

## 5. Finding the way to apply

1. **Input.** A link, or a company and role, sent from the message box of a new application, which takes up to 2000 characters. Text that is one address the tab may open is a link. Any other text is words, except one word that begins as an address does, with letters and a colon, and that the tab may not open, such as a `file:` address or `Acme:Engineer`, which starts nothing. Words start an application with no link and are kept as its first message, so the feed opens with them.
2. **Job boards.** A link on LinkedIn or Indeed starts a run as a link on any other job board does, as the owner chose on 2026-12-07: the agent opens and reads the posting, then looks for the employer's own page. A run that starts from a company and role first runs the search turn of §3.3. The address that turn ends with becomes the application's link when it is an http or https address of at most 2000 characters, as a pasted link must be, and one of the turn's results lists that exact address. An address that no search listed, which the model made up or remembered wrongly, so starts no run. ApplyCalm counts what a call that searched lists, and nothing a call lists that opened a page or looked for words in one, because the model wrote that page's address. The rule has two limits. The model writes its queries, so the text of a page it read can lead it to search for an address and to end with it. Codex 0.174.0 also reports a call that searches and opens a page at once as a search, and its source does not say what the search service lists for the opened page. In both cases `ac_site_confirm` still asks the person about the site before anything of theirs is typed. The link's host is then named for layer 1 of the guard (§4.4) as any job link's host is. When no result lists the address, the run stops and says that no page was found. Words such as a company and a common title can fit several postings. The search is then told to end with the one that fits the words best, and with the newest of those that fit alike, and the turn that reads the posting shows the person which job it is. When the turn's searches listed no page at all, as Codex 0.173.0's list none, the run says that and to update Codex. Try again repeats the search. A found link is kept once, as the application's link, together with the agent's step that shows it in the feed. While a search of the application is queued or at work, and once a link is kept, a second press of Try again starts no search. A search that ends when the application has a link by then changes no link: the turn after it reads the link kept first. That turn is the app's own, so it starts only while no turn is at work. A search reads the words the application started from and nothing else: a message the person sends later starts no search, and it is kept for the turn that reads the posting, to which every message after the starting words is new. Only a search that never began starts on a message, as after a quit before it, since no Try again shows then. The owner chose this on 2026-12-08, in place of the choice of 2026-12-02 that a host a search result names counts as named. The search turn is a change to the lockdown, and its own task.
3. **Search.** The agent looks for the employer's own posting by navigating the employer's site in the built-in browser. A run that started from a company and role opens the page its search turn found.
4. **Route.** The agent calls `ac_route_propose` with one of:
   - `employer_site`: a posting on the employer's own site or application system,
   - `board_only`: no employer page found,
   - `email`: the posting asks for applications by email.
5. **Confirmation.** For `employer_site`, the user confirms the domain before any personal data is typed. The turn that finds the route reads no profile and no CV (§3.6). This guards against lookalike and scam sites, which a search can surface. Confirming adds the host of the route's address only. "Not this site" is kept, and the agent's next turn is told so and looks for another page. The owner chose both on 2026-12-02. "Not this site" also withdraws the route that named the site, which Claude chose the same night while the owner was away (PROGRESS, Questions), and a host the person confirmed before for the application, whatever its status, so a sent application's record then shows, of the hosts it still holds, the one whose first Yes came last, as a Yes on a host it holds adds none, or no site when none is left, which Claude chose on 2026-12-10 (Question 68).

Later, for systems that publish a public job feed, a scheduled scout can list new postings for employers the user follows without any browsing.

---

## 6. Data model (`packages/core`)

### 6.1 Workspace folder

Stored in Electron's app data folder, beside `settings.json`, as the owner chose on 2026-12-02, in a `workspace` folder of its own, because Electron's docs advise keeping an app's files apart from Chromium's own folders there. By Electron's docs, the app data folder on macOS is `~/Library/Application Support/ApplyCalm/`, from the app's `productName`.

```text
<app data folder>/workspace/
├── applycalm.db                        # SQLite index
├── cvs/
│   └── frontend-en.json             # One CV: its name, language, title, summary and the entries it shows
├── templates/
│   └── clean-classic.html
├── attachments/
│   └── 12/                          # The pictures of application 12, outside its folder, so the upload tool takes none
│       └── 1.png                    # A picture the person attached to a message, named by its id
└── applications/
    └── 2026-11-30-example-co-role/
        ├── job.md                   # Archived job description, after the company and role as JSON, as the owner chose on 2026-12-02
        ├── resume.json              # The chosen CV, tailored
        ├── resume.pdf               # The PDF that was uploaded
        ├── answers.json             # Every answer entered
        └── pre-submit.png           # Screenshot before the user submitted
```

### 6.2 Tables

- **`candidate_profile`**: `id`, `full_name`, `email`, `phone`, `location`, `links_json`, `work_auth_json`, `preferences_json`, `updated_at`, `headline`, `notice`, `languages_json`. The last three hold what the approved profile screen shows, as the owner chose on 2026-12-02.
- **`experience_items`**: `id`, `type` (`role | project | education | certification | achievement`), `org`, `title`, `start_date`, `end_date`, `verified_bullets_json`, `skills_json`, `use_in_cvs` (whether the agent may cite it in a tailored CV, on by default, as the owner chose on 2026-12-02), `role_id` (the job a `project` or `achievement` row was saved under, null for any other row). A job on My profile is a `role` row: the company in `org`, the role in `title`, and its dates. Each entry under it is a row of its own, of type `project` or `achievement`, with the job's `org` and id, the entry's name in `title`, each line of its text a bullet, and its skills. The screen groups entries under the job their `role_id` names, so two jobs at one company keep their own entries. The owner chose this on 2026-12-02, and chose `role_id` the same day, after a review found that an entry grouped by `org` moved to the latest job at its company. An entry kept before `role_id` joins that latest job. Removing a row removes it from every CV that lists it, and removing a job removes the entries saved under it, in one transaction, as the owner chose on 2026-12-02. A finished entry with one date, such as a certification, keeps it in `end_date`, and `end_date` is null only for an entry the person still holds or one with no date, as the owner chose on 2026-12-07.
- **`cvs`**: `id`, `name`, `language`, `title`, `summary`, `entry_ids_json` (the profile entries it shows, in order), `template`, `last_used_at`, `updated_at`. No CV shows an entry kept out of CVs, or one entry twice, and storage refuses a CV that would. Keeping an entry out takes it out of every CV that shows it, in one transaction, after My profile has named those CVs and the person has confirmed. The save names the CVs the person read, and it is refused when they are not the CVs that show the entry. An import leaves a kept-out entry out of the CVs it saves, and shows an entry its files list twice once, where it first stands. Migration `0013_cv_entries` took both out of the CVs saved before it. The owner chose these on 2026-12-07 and 2026-12-08.
- **`qa_memory`**: `id`, `question_canonical`, `question_variants_json`, `answer_text`, `category` (`logistics | motivation | compensation | eeo | custom`), `auto_fill`, `updated_at`
- **`applications`**: `id`, `company`, `role_title`, `source_url`, `apply_url`, `route` (`employer_site | board_only | email`), `ats_type`, `status`, `cv_id` (the CV chosen for this job), `posting_state` (`open | closed | unchecked`), `posting_checked_at`, `posting_closed_at`, `fit_summary_json`, `workspace_dir`, `applied_at`, `created_at`, `location`, `updated_at`. The last two give the Applications list each job's place and how long ago it last changed, as the owner chose on 2026-12-02. Every change to an application sets `updated_at`
- **`confirmed_sites`**: `id`, `application_id`, `domain`, `confirmed_at`
- **`status_moves`**: `id`, `application_id`, `status`, `moved_at`. Each status the person chose, by Mark as applied or "Move to", which the record's Activity lists. A move to Applied also sets the application's `applied_at`. Claude added it while the owner was away (PROGRESS, Questions 16)
- **`messages`**: `id`, `application_id`, `text`, `sent_at`. What the person wrote to the agent in the application's message box, which its feed shows and every later turn reads. Claude added it while the owner was away (PROGRESS, Questions 19)
- **`attachments`**: `id`, `message_id`, `name`, `kind` (`gif | jpeg | png | webp`), `bytes`. A picture the person attached to a message. `kind` is what the file's first bytes say, `name` is the name the person's file had, and `bytes` is its size. Its bytes are the file `attachments/<application's id>/<id>.<kind>` of the workspace, which only the person reads. It is outside the application's folder, because `ac_browser_act` may upload any file of that folder to a confirmed site (§4), and whether a picture may go into a form is the owner's to say. A turn is told no picture whose file is gone. One picture holds at most 10 MiB and its name at most 255 characters, and one application at most 20 pictures and 20 MiB. The app's own page sends a message's pictures in one call, `job:message-pictures`, whose schema holds the same limits, and the message is kept with all of them or not at all. The feed asks for each picture by its `id` through `job:picture` and is given it as a data address. Neither call takes or gives a file's path. Claude added it while the owner was away (PROGRESS, Questions 68)
- **`agent_runs`**: `id`, `application_id`, `harness_id`, `model_label`, `parent_run_id` (set for helpers), `state`, `pause_reason`, `events_json`, `handover_brief_json`, `started_at`, `ended_at`
- **`thread_state`**: `application_id`, `pinned`, `settled_at`, `snoozed_until`, `archived_at`
- **`agent_choices`**: `application_id`, `account_id`, `model`, `effort`, `service_tier`. The agent the person picked for an application in its message box ([T3_FEATURES](./T3_FEATURES.md) row 68), kept whole. An application with no row follows Settings. A null `account_id` is the person's own Codex, and a null model, effort or speed is Codex's own. Each run's events start with the account, its name, the model, effort and speed it used, so the feed can show when another agent took over. Claude added it on 2026-12-07
- **`scheduled_tasks`** (later): `id`, `kind` (`scout | follow_up`), `schedule`, `payload_json`, `last_run_at`
- **`harnesses`**: `id`, `installed_version`, `sign_in_state`, `terms_checked_at`, `last_detected_at`
- **`paired_devices`** (phone phase): `id`, `device_name`, `public_key`, `last_seen_at`, `revoked_at`

There is no table or file for AI keys or tokens. ApplyCalm has none.

Sensitive values (government ID, date of birth, bank details, passwords) are never written to `qa_memory` or `answers.json`.

### 6.3 The posting watch

ApplyCalm follows each job's posting, as T3 Code follows a pull request, and the owner chose on 2026-12-01 what a closed posting does (PRD, Journey B, step 10).

- **No AI.** The main process checks the posting itself. No harness runs and no tokens are spent.
- **When.** When the user opens the application, and once a day while ApplyCalm runs.
- **How.** The playbook of the job's system says what a closed posting answers, in its `posting_closed` field ([ATS_PLAYBOOKS](./ATS_PLAYBOOKS.md)). A site with no playbook counts as closed when the job's address answers 404 or 410. Any other answer leaves the state as it was.
- **What it sends.** One request for the job's address, with no cookies and no personal data. The browser's profile is not used.
- **Where it never looks.** A posting whose address is not on the web stays `unchecked`.
- **What changes.** Before the user applied, a closed posting marks the application **Posting closed**, settles its thread and stops the agent. After, `posting_closed_at` records the day and the status stays.

---

## 7. CV engine (`packages/resume-engine`)

1. **Import.** Text is extracted from each PDF or DOCX locally, in the main process. The main process owns the file dialog, and the page sends a dropped file's bytes, never a path. A file is judged by its bytes: a PDF by its first bytes, and a DOCX by a ZIP that holds `word/document.xml`, since a spreadsheet or a Pages file is a ZIP too. Its text stays in the main process for the agent's run, and the page sees each file's name, kind, size and state only. One import takes up to 10 files of up to 10 MB each. A file past that size is read for its first 8 bytes only, which tell a PDF. A second file of a name the import holds is turned away unread, because the tool names each file by its name. The agent starts when the person presses Find entries, so they can add and remove files before any text leaves the computer. The owner chose these on 2026-12-02. A harness run turns it into structured entries, returned through `ac_profile_import_propose` and validated with Effect Schema. An entry that two files share is merged into one, and names both files. The tool refuses a file the run did not read, two CVs for one file, two entries with one id and a CV that lists an entry the proposal does not hold, and takes one proposal for each run. Each file's contact facts come back apart, so ApplyCalm, and not the agent, finds where two files differ and which entries My profile already holds. The user corrects and confirms before anything is saved. Each file becomes one of the user's CVs, which lists the profile entries it shows, in order. The owner chose on 2026-12-02, after a review of the save: an entry the files give is one My profile holds when its type, organisation and title match, in any case or spacing, and their dates overlap, or either has no date, so a job taken again years later is a new job. An entry with one date is dated by it, as the owner chose on 2026-12-07. Each job gets a heading of its own. A project or an achievement goes under the job at its organisation whose dates hold its own, or else the job there that started last. A job with one date starts at it. Claude chose on 2026-12-07, after the council's third round on #153, that a job holds an entry dated by a year when it ran in any month of that year, so a year that two jobs share goes to the later one, and that a job My profile holds is placed by its own dates when they give a start, and by the files' dates otherwise. A new job's own bullets and skills show as an entry the person can untick, and an unticked job is saved with its title and dates only. The owner chose on 2026-12-07 that My profile shows a saved job's own bullets and skills as the job's first row, which the person edits in a form of its own, and that the import and the CV stay as they are. The save writes nothing the review did not show. The owner chose on 2026-12-02, for the real page: education, certificates and an entry under no job show after the jobs, in a section of their own with a heading for each organisation; when no file and no profile gives the person's name, the review asks for it, and Save waits for it; and a Save that succeeds opens My profile. The owner chose on 2026-12-02 that a whole proposal the tool took is kept when Codex stops after it, so the person reviews it and runs no second turn. The owner chose on 2026-12-07 that a Stop beside the line that says the agent is sorting ends the run and stops Codex. The page goes back to the files and keeps nothing the run found, a proposal the tool took before the Stop included. Opening the import again ends a run that an earlier visit left at work, in the same way.
2. **Choosing a CV.** For each job the agent compares the user's CVs with the job's requirements and language, and the fit summary proposes one with its reasons. The same turn writes the fit, the strengths that match and the real gaps, because it is the first turn of a run that reads the profile (§3.6). The user confirms it or picks another, and the application keeps the CV it used. The tools that let the agent read the CVs and propose one change the tool definitions of §3.6, so they are a task of their own (AGENTS.md, rule 28). They are `ac_resume_list` and `ac_resume_propose`, and the card waits on the person, who keeps the proposed CV or picks another; only that choice sets the application's CV. A job gets one proposal: once the person answered the card, no other is taken. ApplyCalm, not the agent, starts the turn that proposes it: after the person's yes on the site card, or after a first turn that ends on a job board or email route. With no CV, no turn starts and the Workspace says so. Skip moves the application to Archived. Claude chose these on 2026-12-03 while the owner was away (PROGRESS, Questions 11 and 12).
3. **Tailoring.** The agent proposes structured patches to the chosen CV (`replace_summary`, `reorder_skills`, `rewrite_bullet`, `add_bullet`, `remove_bullet`), each citing the experience entry it draws on. A patch without a valid citation is rejected. A patch to an entry's bullets cites that entry, and names its bullet by its place in the CV before any change, so the person can keep any of them and drop the rest. `add_bullet` names the bullet its line goes before, or the end. The person may change My profile while the changes wait, so each change to a bullet is kept with the words of the line it names, and an added line with the words of the line it goes before, or with none at the end. A change whose line no longer has those words, because the person edited it or another line took its place, leaves the card and the saved CV, and the rest stay, as the owner chose on 2026-12-08. Two lines of one entry with the same words are twins, and the form cannot tell which of them the person deleted. So each change is also kept with how many lines of its entry had its line's words, and it leaves the card when that number differs. A tailoring may remove every bullet of an entry, and a job left with no line, its own or a project's, prints with its title, organisation and dates only. The owner chose these on 2026-12-08. A project or an achievement under a job prints as its lines among the job's, or as its name when it has none. A tailoring changes no name: one whose every line is removed prints nothing, and one that had no line keeps its name above a line added to it, as the owner chose on 2026-12-08. The UI shows a word-level before and after, with a switch per change. A removed line stays in its place on the card, struck through while its removal is kept, and plain once the person drops it.
4. **PDF.** The approved CV is merged into a single-column, text-selectable HTML template and printed to PDF with Chromium (`webContents.printToPDF`). No LaTeX or other install. The page holds its fonts as data addresses. The main process prints it in a hidden window with scripts off, in a session kept in memory that refuses every address and every permission. The template has no table, picture, header or footer, and a job's dates follow its organisation on the same line, so an application system reads a job as one line. A test reads the PDF's text back and checks every line and its order. The owner approved the template on 2026-12-02; its pictures are in `docs/design/approved/print/`. The CV engine also writes a CV as a DOCX, with its own code and Node's zlib, in Arial with Word's own Title, Heading 1 and bullet styles, and right-to-left paragraphs for Arabic. A tab parts the pieces of a line, since a tab ends a segment in Unicode's bidi algorithm and keeps an Arabic line's phone and email apart. An Arabic CV gets a DOCX beside its PDF (§12.4). The owner chose on 2026-12-02 how a CV's entries print: an Experience section lists each job with its title, organisation and dates, its own bullets, then the bullets of the CV's projects and achievements under that job. Education and Certifications follow, then the projects and achievements under no job, and the CV's order decides the order inside each section. Headings and dates are in the CV's language, and in English for a language with no message file yet. A CV prints the skills of the entries it shows, each once, in its order, and only an Arabic CV prints right to left; the owner chose these the same day. The CVs page shows the CV as a picture of the printed page, which the main process draws in its print window, so the page's content security policy needs no frame.

---

## 8. Phone companion (later phase)

The design goal: review, answer, take control and submit from a phone, using the same live tab as the desktop.

- **Streaming and input.** The desktop sends screencast frames of the tab and receives pointer, text and key events, which it replays through CDP. One frame is sent at a time and the next waits for the phone's acknowledgement. Streaming stops when the last viewer leaves, so nothing is captured while nobody is watching.
- **Transport is an open decision.** A web page served from the desktop over the local network is not a secure context without a trusted certificate, which blocks the browser features this needs. The realistic options are a relay on a real domain or native apps. T3 Code uses a hosted connect service plus native apps, with QR pairing for local networks and Tailscale. Any relay must carry only end-to-end encrypted data, with keys exchanged through the QR code.
- **Security.** A paired phone can control logged-in browser sessions, so pairing needs explicit approval on the desktop, per-device keys, and one-click revocation.
- **The guard still applies.** The phone is a human input source. It changes nothing about what the agent may do.

---

## 9. Security, privacy and distribution

- **What leaves the machine.** Text the agent needs for a task goes to the AI provider the user chose, through the harness. Nothing goes to a ApplyCalm server, because there is none in the desktop phases. The first-run screen says this.
- **No telemetry by default.** Crash reports, if added, are opt-in and contain no personal data.
- **An error nothing catches.** An error that rises to the top of the main process is written, with its time and stack, to a log file in the app's data folder, which stays on the computer. The app keeps running. A notice above every pane of its window says when the error came and where the log file is, with Show log file, which opens the file's folder, and Dismiss. An error that comes again adds to the notice's count, and the notice leaves the error's own words to the file. No system box opens, since it would take the focus. An error while the app starts, before its window opens, is written to the log file, then the system's error box names the file and the app quits: the person has just opened it. When the app stopped because it could not make its data folder or its workspace, or could not make that folder the person's alone, the box says which first and names the folder, as the owner chose on 2026-12-07. A test run never shows that box. The owner chose all of this on 2026-12-04.
- **Untrusted content.** Handled by §3.3 (harness lockdown) and §4.4 (action guard). A user who turns on **Run this AI with my own setup** (§3.3) gives up the lockdown for that harness and keeps the action guard. The design assumes a page can fully hijack the model, and limits what a hijacked model can do to filling fields on a confirmed site.
- **Playbooks ship with the app.** They are reviewed in the repository and bundled with each release. The app does not fetch playbooks at run time.
- **Distribution.**
  - Developer releases: unsigned builds, with clear instructions.
  - Release for everyone: signed and notarized macOS builds, signed Windows installer, auto-update. Non-technical users will not get past an unsigned-app warning.

---

## 10. Week-one spikes

These are the unproven assumptions the design rests on. Each gets a small throwaway test before any feature work.

1. Can Playwright (or plain CDP) take an accessibility snapshot of an embedded Electron tab and act on it reliably?
2. Do employer sign-ins that use Google or another single sign-on work inside the embedded browser? Some providers block sign-in from embedded browsers.
3. For Codex through its app server: can ApplyCalm's Effect service, with T3 Code's Codex client inside Electron's main process, start a session, give it ApplyCalm's MCP server, pause and cancel it? Does the lockdown probe pass ([§3.3](#33-locking-the-harness-down)): built-in tools off, ApplyCalm's prompt, and the user's global configuration, skills and plugins kept out?
4. On a real Greenhouse form: which request submits the application, and can it be held and released?
5. Does the first harness's cheapest model fill a real form correctly from an accessibility snapshot?
6. Can Bun install, bundle and package a minimal Electron app, and which steps still need Node?
7. Does the same storage test pass on Bun and inside Electron against `node:sqlite`, and which test runner works inside Electron?
8. Can Playwright drive the built app for end-to-end tests?
9. Can one MCP tool built with Effect's `McpServer` be called from the first harness?

The roadmap's Phase 0 lists the same spikes, plus four tasks that are not about the design: reserving the name, reading the first harness's terms, sending the Claude Code questions to Anthropic, and a trial run of the council review.

---

## 11. Tech stack

ApplyCalm is its own codebase. T3 Code is the reference, and its choices are proven on the same kind of app, so ApplyCalm follows them where they suit a small project.

**What T3 Code uses** (from its package files, read 2026-11-30)

| Area      | T3 Code                                                                                                                                            |
| :-------- | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo  | pnpm workspaces, Node 26, vite-plus as task and test runner, TypeScript                                                                            |
| Desktop   | Electron 44, electron-builder, electron-updater. The desktop app bundles the server                                                                |
| Web UI    | React 19, Vite, TanStack Router, zustand, Tailwind 4, Base UI components, lucide icons, Tiptap editor                                              |
| Phone     | Expo SDK 58, React Native 0.88, React Navigation                                                                                                   |
| Server    | Node, Effect 4 throughout, zod, playwright-core, one SDK per provider, and its own `effect-acp` package for ACP agents. Tests use `@effect/vitest` |
| Languages | General Translation (`gt-react`, `gt-react-native`). No right-to-left work was visible in the files read                                           |

**What ApplyCalm uses**

| Area                  | Choice                                                                                                                                                   | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| :-------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Packages and scripts  | Bun workspaces, `bun.lock`, TypeScript                                                                                                                   | Bun replaces pnpm. No vite-plus                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Desktop               | Electron, electron-builder, electron-updater                                                                                                             | Same as T3 Code. Electron's main process runs on the Node that Electron ships (Node 24 in Electron 44), and Bun cannot replace that part. The app's bundle ID is `com.applycalm.desktop`, chosen by the owner on 2026-11-30                                                                                                                                                                                                                           |
| UI                    | React 19, Vite, Tailwind 4, Base UI components, lucide icons, zustand                                                                                    | Same family as T3 Code. The owner chose Base UI over shadcn on 2026-12-01                                                                                                                                                                                                                                                                                                                                                                             |
| Phone (later)         | Expo and React Native                                                                                                                                    | Same as T3 Code                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Core and main process | Effect 4, with Effect Schema for every data shape                                                                                                        | Same as T3 Code. One exact version for `effect` and every `@effect/*` package                                                                                                                                                                                                                                                                                                                                                                         |
| Storage               | SQLite through Effect SQL, with `@effect/sql-sqlite-node`                                                                                                | The driver uses Node's built-in `node:sqlite`, so no native module is compiled. It works in Electron 44's main process. Under Bun on macOS it cannot open a database, so storage is tested on Electron's Node ([storage spike](../spikes/storage-sqlite/README.md))                                                                                                                                                                                   |
| Harness connection    | Codex: its app server, through ApplyCalm's own Effect client. Other harnesses: ACP, with `@agentclientprotocol/sdk` under ApplyCalm's own Effect service | One profile per harness (§3.1). Codex chosen by the owner on 2026-11-30, after the Codex spike. ApplyCalm speaks ACP version 1 first. The SDK marks its version 2 entry point experimental. Claude Code is checked when its profile is tested                                                                                                                                                                                                         |
| MCP tool server       | Effect's `McpServer`, from `effect/ai`                                                                                                                   | Chosen by the owner on 2026-11-30, after the Effect spike: OpenCode called its tools, and a cancel interrupted the running handler. Its documentation still marks it `@stability unstable`. The spike ran under Bun and Node, not inside Electron. The Codex spike served it over loopback HTTP (§3.6)                                                                                                                                                |
| Browser driver        | `playwright-core`, or plain CDP if the spike says so                                                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Tests                 | `node:test` in every test file                                                                                                                           | `bun test` runs unit tests. `ELECTRON_RUN_AS_NODE=1 electron --test` runs integration tests on Electron's Node. Chosen by the owner on 2026-11-30, after the storage spike. The renderer's unit tests run on Electron's Node too, chosen on 2026-12-01, because the form of a date or a time depends on the ICU                                                                                                                                       |
| End-to-end tests      | `playwright-core` driving the packaged app over its DevTools port, from `node:test` files                                                                | Run on Electron's Node with `ELECTRON_RUN_AS_NODE=1 electron --test`, so no separate Node install. Chosen by the owner on 2026-12-01, after the [end-to-end spike](../spikes/electron-e2e/README.md). Release builds accept `--remote-debugging-port`, as T3 Code's do. A test build still differs from a release in how it stays out of the owner's focus, which is open for Phase 1. Comparing screenshots needs a package beyond `playwright-core` |
| Languages             | `i18next` with `react-i18next`                                                                                                                           | See §12                                                                                                                                                                                                                                                                                                                                                                                                                                               |

**Bun and Node.** Bun is the developer toolchain: packages, scripts, bundling and unit tests. Node remains inside Electron only: the app's main process, and the integration and end-to-end tests, which run on Electron's Node. The [package spike](../spikes/electron-package/README.md) built and packaged an unsigned macOS app with no Node; signing, an installer, Windows and Linux were not tried. Shipped code never uses Bun-only APIs. The details, the testing rules and the review process are in [ENGINEERING](./ENGINEERING.md).

---

## 12. Languages and right-to-left

ApplyCalm supports several interface languages from the first version, starting with **Arabic and English**. Arabic is written right to left, so layout direction is part of the design from day one. Adding this later means touching every screen.

### 12.1 Three separate languages

| Language                  | What it controls                                   | Set by                                                 |
| :------------------------ | :------------------------------------------------- | :----------------------------------------------------- |
| **Interface language**    | Every label, button, message and menu in ApplyCalm | The user. Defaults to the system language              |
| **Application language**  | The CV and answers sent to an employer             | The language of the job posting, confirmed by the user |
| **Conversation language** | How the agent talks to the user                    | Follows the interface language                         |

A user can run ApplyCalm in Arabic and apply in English, or the reverse.

### 12.2 Interface text

- **No user-visible text in code.** Every string comes from a message file: `locales/en/*.json` and `locales/ar/*.json`. English is the source. A lint rule fails the build on a hardcoded string.
- **Library:** `i18next` with `react-i18next`. It works in both React and React Native, and languages are plain JSON files, so a contributor adds a language with a pull request and no account anywhere.
- **Plurals:** Arabic has six plural forms. Counts always go through the library's plural rules, never through string joining.
- **Numbers and dates:** formatted with the platform's `Intl` functions for the chosen language. Arabic uses Western digits (0 to 9) by default, with a setting for Arabic-Indic digits.
- **Native parts:** application menus, system dialogs and notifications are translated too.
- **Arabic text is written and reviewed by a native speaker.** For the first releases that is the author. Machine translation alone is not accepted for the interface.

### 12.3 Layout direction

- The root element's `dir` is set from the interface language.
- **Logical properties only.** Styles use start and end, never left and right. In Tailwind that means `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-` and `text-start`. A lint rule bans the left and right forms.
- **Icons:** arrows, chevrons and anything that points in the reading direction are mirrored. Other icons are not.
- **Mixed text.** An Arabic interface constantly shows English company names, job titles, addresses and emails. User content is rendered with `dir="auto"` or `<bdi>` so each piece keeps its own direction.
- **The built-in browser is not mirrored.** Web pages keep their own direction, and the address bar is always left to right.
- **Type:** an Arabic interface font is bundled with the app. Arabic text gets no letter-spacing and no uppercase styling, and has room for a taller line height.

### 12.4 Application content

- **CV templates:** one template, which takes the CV's direction. Chromium writes Arabic into the PDF correctly by the PDF spec, and macOS PDFKit reads every word back once its Arabic presentation forms are normalised (NFKC). pdftotext (Poppler) and pdf.js read about a third of the words back wrong: they reverse a ligature such as لا and move a shadda. Every change to the PDF that helps one reader breaks another ([spikes/arabic-pdf](../spikes/arabic-pdf/README.md)). The owner chose on 2026-12-02 to print Arabic CVs unchanged and to save a DOCX beside each, written by ApplyCalm's own code, since a DOCX holds the letters themselves.
- **Profile entries** are stored in the language the user wrote them in. A CV tailored into another language is a translation, shown in the same diff for review.
- **Saved answers** carry a language. Reusing an answer in another language means the agent proposes a translation and the user approves it.
- **Agent brief and playbooks** are written in English, with an explicit instruction naming the conversation language and the application language. Playbooks stay in English so contributors anywhere can read them.
- **Button names in playbooks** are listed per language, because the same application system shows different labels in different languages.
- **The action guard does not depend on language.** It refuses by default, so a form in a language ApplyCalm has never seen is still safe.

### 12.5 Data model additions

- The interface language, the digits (`latn | arab`) and the appearance are settings of this computer, not of the profile. The main process keeps them in `settings.json` in Electron's app data folder, as the owner chose on 2026-12-01. When the app cannot read that file, it renames it to `settings.damaged.json`, starts from the defaults, and says so on the page with the file's path, as the owner chose the same day.
- `experience_items.language`
- `qa_memory.language`
- `applications.language`

### 12.6 Testing

- Every screen has a screenshot test in both directions, and every end-to-end journey runs in both languages ([ENGINEERING §2.3](./ENGINEERING.md)).
- A pseudo-language with long strings catches clipped text.
- The build fails when a message key exists in English and is missing in Arabic.

### 12.7 Phone (later)

React Native handles direction through its own setting, and switching direction needs an app restart. Plan for that when the phone companion is built.
