# T3 Code Feature Map

ApplyCalm aims to be for job applications what T3 Code is for coding. This document lists T3 Code's features and decides, for each, whether ApplyCalm copies it, adapts it, or leaves it out.

**Source:** all 60 pages of `docs/user` in `pingdotgg/t3code`, read on 2026-11-30, plus the tool names visible to an agent in a live T3 Code session. T3 Code is a large product. Copying all of it is not the plan: most rows below are "later" or "no", and Phase 1 stays small.

**Decision key**

| Mark         | Meaning                                                             |
| :----------- | :------------------------------------------------------------------ |
| **P1 to P5** | Build in that roadmap phase                                         |
| **Later**    | Fits ApplyCalm, not scheduled                                       |
| **No**       | Does not apply to job applications, or conflicts with a safety rule |

---

## 1. The core model

| T3 Code                                                                                                                                                                                                                    | ApplyCalm                                                                                                                                                                     | Decision                                 |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------- |
| Drives agents the user installed and signed in to. Sells no tokens                                                                                                                                                         | Same                                                                                                                                                                          | **P1**                                   |
| One adapter per provider (Claude, Codex, OpenCode, Cursor and others), plus ACP for registry agents                                                                                                                        | Same for Codex: `codex app-server` with T3 Code's client. ACP for every other harness, with one small profile each. Codex first, then Claude Code, then other registry agents | **P1, P2, P5**                           |
| Welcome page detects agents and offers Turn on, Install, Sign in                                                                                                                                                           | Same. This is ApplyCalm's "Connect your AI" step                                                                                                                              | **P2**, plain-language version in **P3** |
| Managed Codex: OpenAI's Sign in with ChatGPT. T3 Code keeps the tokens in its own secret store, and can give them to Codex through a second Codex home that links to the person's `~/.codex` but holds its own `auth.json` | Same, for a person who does not already use Codex. Chosen by the owner on 2026-12-01 ([ARCHITECTURE §3.4](./ARCHITECTURE.md))                                                 | **P2**                                   |
| Gives agents its own tools through an MCP server (`t3-code`), with names such as `t3_thread_*`, `preview_*`, `delegate_task`, `request_secret`                                                                             | One MCP server named `applycalm`. Every tool is prefixed `ac_`                                                                                                                | **P1**                                   |
| A thread is one conversation with an agent about a task                                                                                                                                                                    | A thread is one job application                                                                                                                                               | **P1**                                   |
| Projects group threads                                                                                                                                                                                                     | Searches group applications, for example "Backend roles, remote"                                                                                                              | **Later**                                |

---

## 2. Threads

| T3 Code                                                     | ApplyCalm                                                             | Decision  |
| :---------------------------------------------------------- | :-------------------------------------------------------------------- | :-------- |
| Start a thread, pick a project                              | Add a job, which opens its thread                                     | **P1**    |
| Background start: begin a thread and keep working           | Prepare several applications one after another                        | **P2**    |
| Same prompt to several models, one thread each              | Not needed. One application, one agent at a time                      | **No**    |
| Pinned, Active and Settled sections                         | Same, on top of the application statuses                              | **P2**    |
| Settle a finished thread, with auto-settle after inactivity | Settle when rejected, withdrawn or closed                             | **P2**    |
| Snooze until a time, waking early when the agent needs you  | Snooze for follow-ups, such as "check back in a week"                 | **P2**    |
| Archive                                                     | Same                                                                  | **P2**    |
| Search across titles and message contents                   | Search companies, roles, descriptions and answers                     | **P2**    |
| Thread titles, with regenerate                              | Title is "Company, Role" from the application record. No model needed | **P1**    |
| Fork a thread                                               | Fork an application to try a different CV angle for the same job      | **Later** |
| Edit from here (rewind to before a message)                 | Rewind the conversation. Form state on the site cannot be rewound     | **Later** |
| `/clear` for a fresh session in the same thread             | Same                                                                  | **P2**    |
| `/compact`                                                  | Same, where the harness supports it                                   | **Later** |
| Side chats (`/side`, `/btw`)                                | Ask a question about the job without disturbing the form filling      | **Later** |
| Goals (`/goal`)                                             | Not needed. Every thread has one goal: ready to submit                | **No**    |
| Auto-resume threads after restart or crash                  | Same. The application record makes this cheap                         | **P2**    |
| Usage-limit handling: resume at reset, snooze until reset   | Same                                                                  | **P3**    |
| Guest links: share one thread with someone for 24 hours     | Share an application with a friend or mentor for review               | **Later** |
| Copy thread link                                            | Same                                                                  | **Later** |
| Worktree threads, running dev servers, PR links             | Code-specific                                                         | **No**    |

### Handing a thread to another provider

T3 Code lets the user switch provider or model mid-thread. Its docs say it "transfers a budgeted selection of conversation history to the new provider session", and that reasoning traces, raw tool-call state and attachments are not copied.

ApplyCalm does the same, and has an easier job: most of an application's state is structured data that ApplyCalm already holds (the application record, the approved CV, the answers given, the current page). The new harness receives that state plus a short summary of the conversation. **P2.**

---

## 3. Messages and composer

| T3 Code                                                              | ApplyCalm                                                             | Decision                          |
| :------------------------------------------------------------------- | :-------------------------------------------------------------------- | :-------------------------------- |
| Message the agent in a thread                                        | Same                                                                  | **P1**                            |
| Queue or steer a follow-up while the agent works                     | Same                                                                  | **P2**                            |
| Attachments: files, images, folders                                  | Attach a cover letter, portfolio, certificate                         | **P2**                            |
| Context chips: files, PRs (`#`), threads (`@`), models (`@`)         | Chips for other applications, profile entries and models              | **Later**                         |
| `@model` in a prompt: ask another model without switching the thread | Same. "Ask a stronger model to review this CV"                        | **P2**                            |
| Slash commands and skills                                            | A short list of ApplyCalm commands. Playbooks play the role of skills | **Later**                         |
| Cite an assistant reply with a comment                               | Same                                                                  | **Later**                         |
| Prompt recall, prompt stash, suggested next prompt                   | Convenience                                                           | **Later**                         |
| Voice dictation                                                      | Answer question cards by voice                                        | **Later**                         |
| Remember last provider and model                                     | Same                                                                  | **P2**                            |
| Custom models                                                        | Whatever the harness offers                                           | **Later**                         |
| File preview (code, PDF, images, HTML)                               | Preview the CV PDF and attachments                                    | **P1** for the CV, rest **Later** |

---

## 4. Questions, approvals and permission modes

| T3 Code                                                                       | ApplyCalm                                                                                                     | Decision  |
| :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ | :-------- |
| Agent questions shown as a panel the user answers                             | Question cards, with "remember this answer" (`ac_ask_user`)                                                   | **P1**    |
| Files and images in answers                                                   | Same                                                                                                          | **Later** |
| `request_secret`: a private card instead of pasting secrets into chat         | Not copied. The agent never handles passwords. Logins are done by the user in the browser                     | **No**    |
| Four permission modes, from Supervised to Full access. Default is Full access | Two modes: **Ask before each step** and **Fill and ask when unsure** (default). No mode lets the agent submit | **P2**    |
| Plan mode                                                                     | Shown as the fit summary and CV diff before any filling                                                       | **P1**    |
| Subagent approval requests appear in the parent thread                        | Same for helper agents                                                                                        | **P2**    |
| Managed policy for organisations                                              | Not a product for organisations                                                                               | **No**    |

---

## 5. Helper agents and orchestration

T3 Code's docs describe `delegate_task`, which lets an agent hand a task to a subagent that "may choose another provider or model". Subagents can be inspected, stopped with the parent, and are capped at the parent's permissions.

| T3 Code                                                                                    | ApplyCalm                                                                                                                                                                 | Decision |
| :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------- |
| `delegate_task` to another provider or model                                               | `ac_delegate`: ask another harness or model for help, for example a second opinion on the tailored CV, a cover letter draft, or company research                          | **P2**   |
| Provider-native subagents                                                                  | Switched off with the rest of the harness's built-in tools                                                                                                                | **No**   |
| Subagent cards, an Agents tab, stop with parent                                            | Same, simpler                                                                                                                                                             | **P2**   |
| Permission ceiling for subagents                                                           | Helpers are read-only: they see the application record and return text. They cannot use the browser                                                                       | **P2**   |
| `create_threads`, `t3_thread_launch`, `t3_thread_read`, `t3_thread_list`, `t3_thread_wait` | `ac_thread_launch`, `ac_thread_read`, `ac_thread_list`. Used by the job scout to open application threads, and by an agent to reuse an answer from an earlier application | **P5**   |
| Workflows: durable scripts with schedules, webhooks and approvals                          | Too much machinery for this product                                                                                                                                       | **No**   |
| Linked environments and delegation across machines                                         | Not needed                                                                                                                                                                | **No**   |

---

## 6. Tools, MCP and skills

| T3 Code                                                                                       | ApplyCalm                                                                                                                          | Decision        |
| :-------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- | :-------------- |
| Built-in agent tools                                                                          | The `ac_*` tool list in [ARCHITECTURE §3.6](./ARCHITECTURE.md)                                                                     | **P1**, growing |
| User-added MCP servers in settings                                                            | Not in ApplyCalm sessions. Extra tools would widen what a hijacked agent can do with personal data                                 | **No** for now  |
| Skills                                                                                        | Playbooks, which ship with the app and are reviewed                                                                                | **P1**          |
| Plugins                                                                                       | None                                                                                                                               | **No**          |
| Visual replies (`html_render`)                                                                | Fit card and CV diff are built-in views                                                                                            | **No**          |
| Outside agents: external agents connect to T3 Code over MCP with sign-in and permission tiers | An MCP endpoint so the user's own agent elsewhere can say "prepare an application for this job". Same guard, same restricted sites | **P5**          |
| `t3 thread` commands for scripting                                                            | A small CLI for developers                                                                                                         | **Later**       |

---

## 7. Built-in browser

| T3 Code                                                        | ApplyCalm                                                                                     | Decision               |
| :------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- | :--------------------- |
| Built-in browser in the right panel                            | Same. It is the centre of the workspace                                                       | **P1**                 |
| Agent browser tools (`preview_*`) with accessibility snapshots | `ac_browser_navigate`, `ac_browser_snapshot`, `ac_browser_act`, limited by the action guard   | **P1**                 |
| Take control of a tab the agent is using                       | Same                                                                                          | **P1**                 |
| Browser profiles                                               | One profile at first                                                                          | **P1**, more **Later** |
| Cookie import from Chrome, Safari, Firefox                     | Would save signing in again to employer sites, and moves sensitive data. Decide after Phase 1 | **Later**              |
| Viewport presets, zoom, appearance                             | Phone and desktop sizes matter for the phone companion                                        | **P4**                 |
| Element picker and annotations as context                      | Point at a field and say "this is wrong"                                                      | **Later**              |
| Screen recordings                                              | Keep a recording of what the agent did, and make demo videos                                  | **Later**              |
| Find on page                                                   | Same                                                                                          | **P2**                 |
| Floating preview                                               | Convenience                                                                                   | **Later**              |
| Remote tabs streamed from the host                             | The phone companion's live tab                                                                | **P4**                 |
| Port forwarding, preview tunnels, default browser              | Code-specific                                                                                 | **No**                 |

---

## 8. Scheduling and background

| T3 Code                               | ApplyCalm                                                     | Decision   |
| :------------------------------------ | :------------------------------------------------------------ | :--------- |
| Scheduled tasks, recurring or once    | Morning job scout for followed employers. Follow-up reminders | **P5**     |
| Webhook automations                   | Not needed                                                    | **No**     |
| Background service that keeps running | Needed only for the scout and the phone companion             | **P4, P5** |
| Keep awake while agents work          | Same, while an application is being filled                    | **P2**     |

---

## 9. Phone and remote access

| T3 Code                                                                            | ApplyCalm                                                                                  | Decision |
| :--------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- | :------- |
| Phone apps that control the desktop                                                | Phone companion                                                                            | **P4**   |
| QR pairing on a local network or Tailscale                                         | Same                                                                                       | **P4**   |
| T3 Connect: hosted link between devices, with device approval and revocation       | Transport still to decide. Device approval and revocation are required either way          | **P4**   |
| Push notifications and live activity                                               | "Needs you" notifications                                                                  | **P4**   |
| Prompt links: a link that opens the app with a prompt filled in and never sends it | An "Open in ApplyCalm" link carrying a job address, for a browser bookmarklet or extension | **P5**   |
| SSH environments, WSL, multi-route failover, scoped tokens                         | Not needed                                                                                 | **No**   |

---

## 10. Review, files and activity

| T3 Code                                                                                      | ApplyCalm                                                                               | Decision                             |
| :------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :----------------------------------- |
| Diff pane with inline review comments that become instructions                               | CV diff with a switch per change. Inline comments such as "shorter" become instructions | **P1** for the diff, comments **P2** |
| Activity log with expandable tool calls                                                      | Activity feed in plain language, with detail on request                                 | **P1**                               |
| Tool-call display modes                                                                      | One simple and one detailed view                                                        | **P2**                               |
| Screen reader announcements, keyboard focus                                                  | Accessibility matters for a product for everyone                                        | **P3**                               |
| Terminal, source control, pull requests, issues, CI, worktrees, multi-repo projects, devices | Code-specific                                                                           | **No**                               |

---

## 11. Settings, usage and upkeep

| T3 Code                                               | ApplyCalm                                                | Decision                                     |
| :---------------------------------------------------- | :------------------------------------------------------- | :------------------------------------------- |
| One update button for app and providers               | Same                                                     | **P3**                                       |
| Stable and nightly tracks                             | Stable only at first                                     | **Later**                                    |
| Usage page and subscription limits per provider       | Show the limit state of the connected harness            | **P3**                                       |
| Themes, custom CSS                                    | Light, dark and follow-the-system, from the first screen | **P0**. More themes and custom CSS **Later** |
| Custom keybindings                                    | A fixed set of shortcuts                                 | **Later**                                    |
| Diagnostics, logs, `doctor`                           | A "copy diagnostics" button for bug reports              | **P2**                                       |
| Telemetry, on by default with an opt-out              | Off by default                                           | **P1**                                       |
| Import of existing Claude, Codex and Pi conversations | Not relevant                                             | **No**                                       |
| Secrets through 1Password                             | ApplyCalm stores no secrets                              | **No**                                       |

---

## 12. What ApplyCalm has that T3 Code does not

These are the job-specific parts, and where the product's own value is.

- Profile and verified experience entries.
- Saved answers that grow with each application.
- CV tailoring with citations and a visual diff.
- Playbooks per application system.
- Finding the employer's own way to apply.
- The action guard: the agent cannot submit, cannot act on restricted sites, and types personal data only into confirmed sites.
- Application tracking with an archive of what was sent.
