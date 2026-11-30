# ApplyCalm

**An open-source desktop app that helps anyone apply for jobs, using the AI agent they already have.**

> Status: specification and Phase 0 spikes. There is no app code yet.
>
> Website: `applycalm.com` (registered, no site yet).

ApplyCalm works the way [T3 Code](https://github.com/pingdotgg/t3code) works for coding. It has no AI of its own. It sits between a set of job-application tools (a built-in browser, your profile, your CV) and an AI harness you choose, such as OpenCode, Claude Code or Codex. ApplyCalm starts the harness through the open Agent Client Protocol, with the harness's own shell, file and network tools switched off and only ApplyCalm's tools available. You sign in to that harness yourself, through its vendor's own sign-in. ApplyCalm never sees your AI credentials and never resells usage.

---

## What it does

1. **You pick a job.** Paste a link, or name a company and role.
2. **The agent finds a way to apply.** It looks for the employer's own application page first.
3. **It tailors your CV and shows you the changes.** You approve or reject each one.
4. **It fills the form in a browser you can see.** When it meets a question it cannot answer from your profile, it asks you once and remembers the answer.
5. **It stops before Submit.** You read the form and press Submit yourself.

## Principles

1. **You press Submit.** The agent has no way to submit an application. This is enforced in code, in layers, and tested (see [ARCHITECTURE §4](./docs/ARCHITECTURE.md)). An advanced setting lets you run your AI with your own tools and skills. It is off by default, and with it on this guarantee covers ApplyCalm's browser only.
2. **Fewer, better applications.** ApplyCalm is for careful applications to jobs you want. It is not a mass-apply tool.
3. **Stored on your computer.** Your CV, answers, logins and history live in a folder on your machine. When the agent works on an application, the text it needs (your CV, the job description, the page it is filling) goes to the AI provider you chose. Nothing goes to a ApplyCalm server.
4. **Grounded in your real experience.** Every tailored line must point to an entry in your profile, and you review every change. The agent asks when it does not know.
5. **Respect for each site's rules.** The agent does not act on LinkedIn or Indeed, does not solve CAPTCHAs, and does not disguise itself.
6. **No terminal.** The goal is that anyone can install and use it. Developers come first because they can live with rough edges.
7. **Arabic and English from the first version.** The interface is translated and works right to left. Other languages are added as plain files.

## Who it is for

The goal is everyone. The popular open-source job tools all need a terminal, which shuts out most job seekers. The first releases target developers, who already have a harness installed and can report what breaks. The guided install and plain-language onboarding for everyone else come after the core loop is proven (see the [roadmap](./docs/ROADMAP.md)).

## AI access

| You have                                     | What ApplyCalm does                                                                                                                                          |
| :------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A harness already installed                  | Detects it and uses it                                                                                                                                       |
| A Claude or ChatGPT subscription, no harness | Installs the vendor's official harness, unmodified, and opens the vendor's own sign-in                                                                       |
| Nothing                                      | Installs OpenCode and uses its free models. These are weaker, and some free models may use what you send for training, so ApplyCalm says so before you start |

Each vendor sets its own rules for apps that drive its harness. ApplyCalm enables a harness only after its terms have been checked (see [ARCHITECTURE §3.5](./docs/ARCHITECTURE.md)).

---

## Documentation

| Document                                         | Purpose                                                                        |
| :----------------------------------------------- | :----------------------------------------------------------------------------- |
| [Product requirements](./docs/PRD.md)            | Users, journeys, screens, safety rules, non-goals                              |
| [Architecture](./docs/ARCHITECTURE.md)           | Harness bridge, tool contract, browser engine, action guard, data model        |
| [T3 Code feature map](./docs/T3_FEATURES.md)     | Every T3 Code feature, and whether ApplyCalm copies, adapts or skips it        |
| [Playbooks spec](./docs/ATS_PLAYBOOKS.md)        | How Markdown playbooks guide the agent through each application system         |
| [Greenhouse playbook](./playbooks/greenhouse.md) | First playbook (draft, not yet tested on live forms)                           |
| [Engineering](./docs/ENGINEERING.md)             | Bun and Effect toolchain, test-first rule, end-to-end tests, AI council review |
| [Roadmap](./docs/ROADMAP.md)                     | Phases, exit tests, open decisions                                             |
| [Design](./docs/DESIGN.md)                       | How screens are designed, checked and approved before they are built           |
| [Checks](./docs/CHECKS.md)                       | Every rule agents work under, and the command that enforces it                 |

## Planned repository layout

```text
applycalm/
├── apps/
│   ├── desktop/              # Electron app: UI and built-in browser
│   └── mobile/               # Phone companion (later phase)
├── packages/
│   ├── core/                 # Schemas, SQLite storage, workspace files, state machines
│   ├── harness-bridge/       # ACP client, one profile per AI harness, ApplyCalm's MCP tool server
│   ├── browser-engine/       # Embedded browser, CDP relay, tab ownership, action guard
│   ├── resume-engine/        # CV import, tailoring diff, HTML-to-PDF
│   └── ui/                   # Shared React components
├── playbooks/                # One Markdown file per application system
├── tests/
│   ├── e2e/                  # End-to-end journeys, run in Arabic and English
│   └── fixtures/             # Recorded forms and recorded harness sessions
└── docs/
```

## License

MIT. See [LICENSE](./LICENSE).
