# Contributing to ApplyCalm

Thank you for helping. ApplyCalm fills in job applications while the person watches, so a mistake can cost someone a job or leak their details. The rules below are strict for that reason.

Report a security problem privately, as [SECURITY.md](./SECURITY.md) says. For anything large, open an issue first, so you don't build something that doesn't fit.

## Set up

You need [Bun](https://bun.sh) 1.4.5 and git. The desktop end-to-end tests run on macOS.

1. Run `bun install`. It also turns on the git hooks.
2. Run `bun run desktop:dev` to start the app with hot reload.
3. The commit hook runs `bun run check:changed`: the formatter, the linter, the type checker, the repository's own rules and the tests linked to what you changed. CI runs every test.

`bun run fmt` fixes formatting. `bun run desktop:e2e` builds a test copy of the app and drives it.

## Change code

- Read [AGENTS.md](./AGENTS.md). It holds the full rules, for people and AI agents alike.
- Write a failing test first, then the code.
- Keep to one change per pull request.
- Use made-up names and jobs. Never put a real CV, a real application or a real person's details in a test, a screenshot or an issue.
- Ask in an issue before you add a dependency.
- Put every word a person reads in both `apps/desktop/locales/en` and `apps/desktop/locales/ar`. If you don't write Arabic, say so in the pull request and someone will help.
- End the message of a commit that changes code with a line that starts with `Verified:` and says what you ran and saw. The commit hook checks for it, and for a change to [PROGRESS.md](./PROGRESS.md).
- Show a screenshot of anything that looks different.

A change to what the agent may press, to its tools or to how its AI harness is locked down gets a slower review. The owner reads those line by line.

## Get your change merged

GitHub runs these jobs on every pull request. Click a failed one to read what it refused.

| Job                            | What it asks for                                                                                                                                 |
| :----------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `check`                        | Everything `bun run check` runs on your computer                                                                                                 |
| `tests-changed`                | A change to code adds or changes a test                                                                                                          |
| `red-check`                    | At least one changed test fails on the old code, which shows that it tests your change                                                           |
| `coverage`                     | Each package's tests cover at least its recorded share of the code                                                                               |
| `audit`, `dependency-review`   | No package with a known security hole                                                                                                            |
| `secrets`, CodeQL, `workflows` | No key or password in the files, no unsafe code and no unsafe CI job                                                                             |
| `end-to-end on macOS`          | The app still fills forms, holds a submission and hands the tab over. GitHub doesn't require it, but a maintainer reads a failure before merging |

Some changes can't have a failing test, such as a rename or a fix to a sentence. Write a line in the pull request that starts with `Exemption:` and gives the reason. A maintainer then adds the label `refactor`, `tests-only`, `text-only` or `spike`.

Never weaken a test or a check to turn a job green. If you think one is wrong, say so in the pull request.

A maintainer runs the rest of the end-to-end tests, in Arabic and English, and the long safety tests when you touched the action guard. AI models from three vendors review every pull request. Each finding is fixed or answered there, and you need no account with any of them. The owner reads and merges a change to the guard, the agent's tools, the harness lockdown, Electron's security settings, the database or the checks. Until the roadmap is built, the owner's agent may merge one and the owner reads it later. [ENGINEERING §6](./docs/ENGINEERING.md) has the full list of gates.

## Write a playbook

A playbook is a Markdown file in [playbooks](./playbooks) that tells the agent what is odd about one application system, such as a list that only opens when you type. ApplyCalm fills forms without one too, so write a playbook only when the agent gets something wrong.

1. Copy [greenhouse.md](./playbooks/greenhouse.md) and read the [playbook format](./docs/ATS_PLAYBOOKS.md).
2. Set `status: draft`, `tier: community` and an empty `allowed_buttons` list.
3. Give `url_patterns` that match only this system's own addresses.
4. Describe what you saw on real forms. Name a field by its label and never by its CSS class. When a form stands behind an account, work from the system's documentation and employers' guides, and say in the note at the top that nobody has checked it on a real form.
5. In the pull request, say which public forms you looked at and when. Don't send an application to test a playbook.

No playbook can let the agent submit an application. ApplyCalm's code stops that whatever the file says.

Fixing the text of a playbook is an easy first contribution. A change to `status`, `url_patterns`, `allowed_buttons` or `submit_request_patterns` needs a maintainer's review and a recorded form for the tests.

## Licence

Your contribution is under the [MIT licence](./LICENSE), like the rest of ApplyCalm.
