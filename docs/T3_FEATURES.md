# T3 Code Feature Map

ApplyCalm aims to be for job applications what T3 Code is for coding. This document lists T3 Code's features and decides, for each, whether ApplyCalm copies it, adapts it, or leaves it out.

**Source:** all 60 pages of `docs/user` in `pingdotgg/t3code`, read on 2026-11-30, plus the tool names visible to an agent in a live T3 Code session. The owner chose on 2026-12-01 to build every T3 Code feature that can serve job applications, so every row has a phase. A row says **No** only when the feature is specific to code or breaks a safety rule or a principle of the README, and it says which. Phase 1 still builds only the rows marked **P1**. The owner read the rows that gave a feature a new meaning and kept each one on 2026-12-01: the search goal, guest links, tailoring with two models, the managed policy file, linked environments in Phase 4 and the posting watch in Phase 2.

**Decision key**

| Mark         | Meaning                                                                |
| :----------- | :--------------------------------------------------------------------- |
| **P1 to P5** | Build in that roadmap phase                                            |
| **No**       | Specific to code, or breaks a safety rule or a principle of the README |

---

## 1. The core model

| T3 Code                                                                                                                                                                                                                    | ApplyCalm                                                                                                                                                                     | Decision                       |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------- |
| Drives agents the user installed and signed in to. Sells no tokens                                                                                                                                                         | Same                                                                                                                                                                          | **P1**                         |
| One adapter per provider (Claude, Codex, OpenCode, Cursor and others), plus ACP for registry agents                                                                                                                        | Same for Codex: `codex app-server` with T3 Code's client. ACP for every other harness, with one small profile each. Codex first, then Claude Code, then other registry agents | **P1, P2, P5**                 |
| Welcome page detects agents and offers Turn on, Install, Sign in                                                                                                                                                           | Same, in Settings' Providers since 2026-12-06 (section 11); plain-language onboarding in **P3**                                                                               | **P1 (Codex)**, **P2**, **P3** |
| Managed Codex: OpenAI's Sign in with ChatGPT. T3 Code keeps the tokens in its own secret store, and can give them to Codex through a second Codex home that links to the person's `~/.codex` but holds its own `auth.json` | Same, for a person who does not already use Codex. Chosen by the owner on 2026-12-01 ([ARCHITECTURE §3.4](./ARCHITECTURE.md))                                                 | **P2**                         |
| Gives agents its own tools through an MCP server (`t3-code`), with names such as `t3_thread_*`, `preview_*`, `delegate_task`, `request_secret`                                                                             | One MCP server named `applycalm`. Every tool is prefixed `ac_`                                                                                                                | **P1**                         |
| A thread is one conversation with an agent about a task                                                                                                                                                                    | A thread is one job application                                                                                                                                               | **P1**                         |
| Projects group threads                                                                                                                                                                                                     | Searches group applications, for example "Backend roles, remote"                                                                                                              | **P2**                         |

---

## 2. Threads

| T3 Code                                                                       | ApplyCalm                                                                                                                                                                                                                                                                                                             | Decision |
| :---------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- |
| Start a thread, pick a project                                                | Add a job, which opens its thread                                                                                                                                                                                                                                                                                     | **P1**   |
| Background start: begin a thread and keep working                             | Prepare several applications one after another                                                                                                                                                                                                                                                                        | **P2**   |
| Same prompt to several models, one thread each                                | Tailor the CV with two models, one thread each, and keep the better draft                                                                                                                                                                                                                                             | **P3**   |
| Pinned, Active and Settled sections                                           | Same, on top of the application statuses                                                                                                                                                                                                                                                                              | **P2**   |
| Settle a finished thread, with auto-settle after inactivity                   | Settle when rejected, withdrawn or closed                                                                                                                                                                                                                                                                             | **P2**   |
| Snooze until a time, waking early when the agent needs you                    | Snooze for follow-ups, such as "check back in a week"                                                                                                                                                                                                                                                                 | **P2**   |
| Archive                                                                       | Same                                                                                                                                                                                                                                                                                                                  | **P2**   |
| Search across titles and message contents                                     | Search companies, roles, descriptions and answers                                                                                                                                                                                                                                                                     | **P2**   |
| Thread titles, with regenerate                                                | Title is "Company, Role" from the application record. No model needed                                                                                                                                                                                                                                                 | **P1**   |
| Fork a thread                                                                 | Fork an application to try a different CV for the same job                                                                                                                                                                                                                                                            | **P3**   |
| Edit from here (rewind to before a message)                                   | Rewind the conversation. Form state on the site cannot be rewound                                                                                                                                                                                                                                                     | **P3**   |
| `/clear` for a fresh session in the same thread                               | Same                                                                                                                                                                                                                                                                                                                  | **P2**   |
| `/compact`                                                                    | Same, where the harness supports it                                                                                                                                                                                                                                                                                   | **P2**   |
| Side chats (`/side`, `/btw`)                                                  | Ask a question about the job without disturbing the form filling                                                                                                                                                                                                                                                      | **P3**   |
| Goals (`/goal`)                                                               | A goal for the search, such as five careful applications this week, that the scout and the Needs you list work toward                                                                                                                                                                                                 | **P5**   |
| Auto-resume threads after restart or crash                                    | Same. The application record makes this cheap                                                                                                                                                                                                                                                                         | **P2**   |
| Usage-limit handling: resume at reset, snooze until reset                     | Same                                                                                                                                                                                                                                                                                                                  | **P3**   |
| Guest links: share one thread with someone for 24 hours                       | Share an application with a friend or mentor for review, over the phone companion's end-to-end encrypted connection, since nothing goes to an ApplyCalm server                                                                                                                                                        | **P5**   |
| Copy thread link                                                              | Copy a link that opens the application in ApplyCalm                                                                                                                                                                                                                                                                   | **P2**   |
| PR links with their live state. A thread settles when its pull request merges | The job posting with its live state. ApplyCalm checks it without the AI when the application opens and once a day. A posting that closes before the user applied marks the application **Posting closed** and settles its thread. After the user applied, the record notes the day. Chosen by the owner on 2026-12-01 | **P2**   |
| Worktree threads, running dev servers                                         | Specific to code                                                                                                                                                                                                                                                                                                      | **No**   |

### Handing a thread to another provider

T3 Code lets the user switch provider or model mid-thread. Its docs say it "transfers a budgeted selection of conversation history to the new provider session", and that reasoning traces, raw tool-call state and attachments are not copied.

ApplyCalm does the same, and has an easier job: most of an application's state is structured data that ApplyCalm already holds (the application record, the approved CV, the answers given, the current page). The new harness receives that state plus a short summary of the conversation. **P2.**

---

## 3. Messages and composer

| T3 Code                                                              | ApplyCalm                                                             | Decision                           |
| :------------------------------------------------------------------- | :-------------------------------------------------------------------- | :--------------------------------- |
| Message the agent in a thread                                        | Same                                                                  | **P1**                             |
| Queue or steer a follow-up while the agent works                     | Same                                                                  | **P2**                             |
| Attachments: files, images, folders                                  | Attach a cover letter, portfolio, certificate                         | **P2**                             |
| Context chips: files, PRs (`#`), threads (`@`), models (`@`)         | Chips for other applications, profile entries and models              | **P3**                             |
| `@model` in a prompt: ask another model without switching the thread | Same. "Ask a stronger model to review this CV"                        | **P2**                             |
| Slash commands and skills                                            | A short list of ApplyCalm commands. Playbooks play the role of skills | **P2**                             |
| Cite an assistant reply with a comment                               | Same                                                                  | **P3**                             |
| Prompt recall, prompt stash, suggested next prompt                   | Convenience                                                           | **P3**                             |
| Voice dictation                                                      | Answer question cards by voice                                        | **P3**                             |
| Remember last provider and model                                     | Same                                                                  | **P2**                             |
| Custom models                                                        | Whatever the harness offers                                           | **P2**                             |
| File preview (code, PDF, images, HTML)                               | Preview the CV PDF and attachments                                    | **P1** for the CV, the rest **P2** |

---

## 4. Questions, approvals and permission modes

| T3 Code                                                                       | ApplyCalm                                                                                                                                                                 | Decision |
| :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------- |
| Agent questions shown as a panel the user answers                             | Question cards, with "remember this answer" (`ac_ask_user`)                                                                                                               | **P1**   |
| Files and images in answers                                                   | Same                                                                                                                                                                      | **P2**   |
| `request_secret`: a private card instead of pasting secrets into chat         | Not copied. The agent never handles passwords, a safety rule. Logins are done by the user in the browser                                                                  | **No**   |
| Four permission modes, from Supervised to Full access. Default is Full access | Two modes: **Ask before each step** and **Fill and ask when unsure** (default). No mode lets the agent submit                                                             | **P2**   |
| Plan mode                                                                     | Shown as the fit summary and CV diff before any filling                                                                                                                   | **P1**   |
| Subagent approval requests appear in the parent thread                        | Same for helper agents                                                                                                                                                    | **P2**   |
| Managed policy for organisations                                              | A settings file a career service or a bootcamp hands its members, such as more restricted sites and the playbooks it has reviewed. It can add limits and never remove one | **P5**   |

---

## 5. Helper agents and orchestration

T3 Code's docs describe `delegate_task`, which lets an agent hand a task to a subagent that "may choose another provider or model". Subagents can be inspected, stopped with the parent, and are capped at the parent's permissions.

| T3 Code                                                                                    | ApplyCalm                                                                                                                                                                 | Decision       |
| :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------- |
| `delegate_task` to another provider or model                                               | `ac_delegate`: ask another harness or model for help, for example a second opinion on the tailored CV, a cover letter draft, or company research                          | **P2**         |
| Provider-native subagents                                                                  | Switched off with the rest of the harness's built-in tools, a safety rule (the lockdown)                                                                                  | **No**         |
| Subagent cards, an Agents tab, stop with parent                                            | Same, simpler                                                                                                                                                             | **P2**         |
| Permission ceiling for subagents                                                           | Helpers are read-only: they see the application record and return text. They cannot use the browser                                                                       | **P2**         |
| `create_threads`, `t3_thread_launch`, `t3_thread_read`, `t3_thread_list`, `t3_thread_wait` | `ac_thread_launch`, `ac_thread_read`, `ac_thread_list`. Used by the job scout to open application threads, and by an agent to reuse an answer from an earlier application | **P5**         |
| Workflows: durable scripts with schedules, webhooks and approvals                          | ApplyCalm's own background jobs: the posting watch, the job scout and follow-up reminders                                                                                 | **P2**, **P5** |
| Linked environments and delegation across machines                                         | Open the desktop's applications from another computer, over the phone companion's connection                                                                              | **P4**         |

---

## 6. Tools, MCP and skills

| T3 Code                                                                                       | ApplyCalm                                                                                                                                                                                 | Decision        |
| :-------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------- |
| Built-in agent tools                                                                          | The `ac_*` tool list in [ARCHITECTURE §3.6](./ARCHITECTURE.md)                                                                                                                            | **P1**, growing |
| User-added MCP servers in settings                                                            | Not in ApplyCalm sessions, a safety rule: extra tools would widen what a hijacked agent can do with personal data. The advanced switch **Run this AI with my own setup** covers this need | **No**          |
| Skills                                                                                        | Playbooks, which ship with the app and are reviewed                                                                                                                                       | **P1**          |
| Plugins                                                                                       | Not copied, a safety rule: outside code would run beside personal data. Playbooks are the reviewed way to extend ApplyCalm                                                                | **No**          |
| Visual replies (`html_render`)                                                                | Not copied, a safety rule: the agent's HTML would run in the app beside personal data. The fit card and the CV diff are built-in views                                                    | **No**          |
| Outside agents: external agents connect to T3 Code over MCP with sign-in and permission tiers | An MCP endpoint so the user's own agent elsewhere can say "prepare an application for this job". Same guard, same restricted sites                                                        | **P5**          |
| `t3 thread` commands for scripting                                                            | A small CLI for developers                                                                                                                                                                | **P2**          |

---

## 7. Built-in browser

| T3 Code                                                        | ApplyCalm                                                                                                  | Decision            |
| :------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- | :------------------ |
| Built-in browser in the right panel                            | Same. It is the centre of the workspace                                                                    | **P1**              |
| Agent browser tools (`preview_*`) with accessibility snapshots | `ac_browser_navigate`, `ac_browser_snapshot`, `ac_browser_act`, limited by the action guard                | **P1**              |
| Take control of a tab the agent is using                       | Same                                                                                                       | **P1**              |
| Browser profiles                                               | One profile at first                                                                                       | **P1**, more **P3** |
| Cookie import from Chrome, Safari, Firefox                     | Would save signing in again to employer sites, and moves sensitive data. Decided with the owner in Phase 3 | **P3**              |
| Viewport presets, zoom, appearance                             | Phone and desktop sizes matter for the phone companion                                                     | **P4**              |
| Element picker and annotations as context                      | Point at a field and say "this is wrong"                                                                   | **P2**              |
| Screen recordings                                              | Keep a recording of what the agent did, and make demo videos                                               | **P3**              |
| Find on page                                                   | Same                                                                                                       | **P2**              |
| Floating preview                                               | Convenience                                                                                                | **P3**              |
| Remote tabs streamed from the host                             | The phone companion's live tab                                                                             | **P4**              |
| Port forwarding, preview tunnels, default browser              | Specific to code                                                                                           | **No**              |

---

## 8. Scheduling and background

| T3 Code                               | ApplyCalm                                                                                                  | Decision   |
| :------------------------------------ | :--------------------------------------------------------------------------------------------------------- | :--------- |
| Scheduled tasks, recurring or once    | Morning job scout for followed employers. Follow-up reminders                                              | **P5**     |
| Webhook automations                   | Not copied: a webhook needs an address on the internet, and ApplyCalm runs no server (README, principle 3) | **No**     |
| Background service that keeps running | Needed only for the scout and the phone companion                                                          | **P4, P5** |
| Keep awake while agents work          | Same, while an application is being filled                                                                 | **P2**     |

---

## 9. Phone and remote access

| T3 Code                                                                            | ApplyCalm                                                                                  | Decision |
| :--------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- | :------- |
| Phone apps that control the desktop                                                | Phone companion                                                                            | **P4**   |
| QR pairing on a local network or Tailscale                                         | Same                                                                                       | **P4**   |
| T3 Connect: hosted link between devices, with device approval and revocation       | Transport still to decide. Device approval and revocation are required either way          | **P4**   |
| Push notifications and live activity                                               | "Needs you" notifications                                                                  | **P4**   |
| Prompt links: a link that opens the app with a prompt filled in and never sends it | An "Open in ApplyCalm" link carrying a job address, for a browser bookmarklet or extension | **P5**   |
| WSL                                                                                | Detect and drive a harness installed inside WSL on Windows                                 | **P3**   |
| Multi-route failover, scoped tokens                                                | The phone companion's connection and its per-device tokens                                 | **P4**   |
| SSH environments                                                                   | Specific to code                                                                           | **No**   |

---

## 10. Review, files and activity

| T3 Code                                                                                      | ApplyCalm                                                                               | Decision                             |
| :------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :----------------------------------- |
| Diff pane with inline review comments that become instructions                               | CV diff with a switch per change. Inline comments such as "shorter" become instructions | **P1** for the diff, comments **P2** |
| Activity log with expandable tool calls                                                      | Activity feed in plain language, with detail on request                                 | **P1**                               |
| Tool-call display modes                                                                      | One simple and one detailed view                                                        | **P2**                               |
| Screen reader announcements, keyboard focus                                                  | Accessibility matters for a product for everyone                                        | **P3**                               |
| Terminal, source control, pull requests, issues, CI, worktrees, multi-repo projects, devices | Specific to code. A pull request's live state becomes the job posting's, in §2          | **No**                               |

---

## 11. Settings, usage and upkeep

| T3 Code                                                                                      | ApplyCalm                                                                                                                                                                                                                                                    | Decision                                  |
| :------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------- |
| One update button for app and providers                                                      | Same                                                                                                                                                                                                                                                         | **P3**                                    |
| Stable and nightly tracks                                                                    | Stable only at first                                                                                                                                                                                                                                         | **P3**                                    |
| Usage page and subscription limits per provider                                              | Show the limit state of the connected harness                                                                                                                                                                                                                | **P3**                                    |
| Themes, custom CSS                                                                           | Light, dark and follow-the-system, from the first screen                                                                                                                                                                                                     | **P0**. More themes and custom CSS **P3** |
| Custom keybindings                                                                           | A fixed set of shortcuts                                                                                                                                                                                                                                     | **P3**                                    |
| Diagnostics, logs, `doctor`                                                                  | A "copy diagnostics" button for bug reports                                                                                                                                                                                                                  | **P2**                                    |
| Providers settings: each provider's status, version, Install, sign-in, model and binary path | Same, for Codex, Claude Code, Antigravity, OpenCode, Grok Build, Kiro and Pi. A CLI inside the provider's desktop app counts. Install runs the vendor's script where it asks nothing. Sign-in, model and path for Codex only, the one that runs applications | **P1**. Other providers' sign-in **P2**   |
| A provider's on and off switch, Sign out and display name                                    | Once a second provider runs applications: until then nothing uses them                                                                                                                                                                                       | **P2**                                    |
| A provider's launch arguments, environment and home folder                                   | Not offered: ApplyCalm sets the harness's arguments for its lockdown, a safety rule                                                                                                                                                                          | **No**                                    |
| The Codex account's email and plan                                                           | Same, read live from Codex and kept out of diagnostics                                                                                                                                                                                                       | **P2**                                    |
| Telemetry, on by default with an opt-out                                                     | Off by default                                                                                                                                                                                                                                               | **P1**                                    |
| Import of existing Claude, Codex and Pi conversations                                        | Specific to code: those conversations are about code                                                                                                                                                                                                         | **No**                                    |
| Secrets through 1Password                                                                    | Not copied: ApplyCalm stores no secrets, a safety rule                                                                                                                                                                                                       | **No**                                    |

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
