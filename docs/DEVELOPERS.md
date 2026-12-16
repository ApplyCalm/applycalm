# ApplyCalm for developers

ApplyCalm works the way [T3 Code](https://github.com/pingdotgg/t3code) works for coding. It has no AI of its own. It connects a set of job-application tools, including a built-in browser, your profile and your CV, to an AI harness you choose, such as Codex or Claude Code.

ApplyCalm starts Codex through Codex's own app server, as T3 Code does, and other harnesses through the open Agent Client Protocol. By default, ApplyCalm switches off the harness's own shell, file and network tools and exposes only ApplyCalm's MCP tools. An advanced setting lets a user run a harness with their own tools and skills. It is off by default, and with it on the submission guarantee covers ApplyCalm's browser only.

Not all of this is built yet. The Codex client, its lockdown and ApplyCalm's MCP tool server are in `packages/harness-bridge`, with the tools for the profile, CV import, the job and its route, the CVs, the browser, questions to the person, the handoff and playbooks. The Agent Client Protocol client and the advanced setting are not built. The [roadmap](./ROADMAP.md) lists what is still to come.

ApplyCalm supports two kinds of AI credentials, both for Codex. You can sign in with ChatGPT or enter an OpenAI API key in Settings under Providers → Codex. Codex keeps the ChatGPT token or API key on your computer in the selected account’s Codex home. Connecting a key can replace the sign-in for that home, including one used by the Codex CLI. ApplyCalm passes the key to Codex over standard input and saves no copy in Settings. OpenAI bills key usage at API rates. ApplyCalm never resells usage.

## AI access

| You have                                     | What ApplyCalm does                                                                    |
| :------------------------------------------- | :------------------------------------------------------------------------------------- |
| A harness already installed                  | Detects it and uses it                                                                 |
| An OpenAI API key                            | Lets you sign in to the selected Codex account in Settings                             |
| A Claude or ChatGPT subscription, no harness | Installs the vendor's official harness, unmodified, and opens the vendor's own sign-in |

Each vendor sets its own rules for apps that drive its harness. ApplyCalm enables a harness only after its terms have been checked. See [ARCHITECTURE §3.5](./ARCHITECTURE.md).

## Documentation

| Document                                          | Purpose                                                                        |
| :------------------------------------------------ | :----------------------------------------------------------------------------- |
| [Product requirements](./PRD.md)                  | Users, journeys, screens, safety rules, non-goals                              |
| [Architecture](./ARCHITECTURE.md)                 | Harness bridge, tool contract, browser engine, action guard, data model        |
| [T3 Code feature map](./T3_FEATURES.md)           | Every T3 Code feature, and whether ApplyCalm copies, adapts or skips it        |
| [Playbooks spec](./ATS_PLAYBOOKS.md)              | How Markdown playbooks guide the agent through each application system         |
| [Greenhouse playbook](../playbooks/greenhouse.md) | First playbook (draft, not yet tested on live forms)                           |
| [Engineering](./ENGINEERING.md)                   | Bun and Effect toolchain, test-first rule, end-to-end tests, AI council review |
| [Roadmap](./ROADMAP.md)                           | Phases, exit tests, open decisions                                             |
| [Design](./DESIGN.md)                             | How screens are designed, checked and approved before they are built           |
| [Checks](./CHECKS.md)                             | Every rule agents work under, and the command that enforces it                 |

## Planned repository layout

```text
applycalm/
├── apps/
│   ├── desktop/              # Electron app: UI and built-in browser
│   └── mobile/               # Phone companion (later phase)
├── packages/
│   ├── core/                 # Schemas, SQLite storage, workspace files, state machines
│   ├── harness-bridge/       # Codex client, ACP client, one profile per AI harness, ApplyCalm's MCP tool server
│   ├── browser-engine/       # Embedded browser, CDP relay, tab ownership, action guard
│   ├── resume-engine/        # CV import, tailoring diff, HTML-to-PDF
│   └── ui/                   # Shared React components
├── playbooks/                # One Markdown file per application system
├── tests/
│   ├── e2e/                  # End-to-end journeys, run in Arabic and English
│   └── fixtures/             # Recorded harness sessions
└── docs/
```
