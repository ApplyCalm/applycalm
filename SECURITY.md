# Security policy

ApplyCalm has no release yet. This policy covers the code on the `main` branch.

## Report a problem privately

Open the repository's **Security** tab and choose **Report a vulnerability**. GitHub sends the report to the maintainer only. Do not open a public issue or a pull request for a security problem.

Include the steps that reproduce it, what you expected and what happened. You get a first answer within seven days.

## What counts

- Any way the agent can submit an application. The user alone presses Submit ([ARCHITECTURE §4](./docs/ARCHITECTURE.md)).
- Any way page content or a tool result gives the agent a capability it should not have.
- Personal data typed into, or sent to, a site the user did not confirm, or sent anywhere other than the AI provider the user chose.
- A way around the restricted-site list.
- File access outside the application's folder.
- A harness that keeps its own shell, file or network tools while ApplyCalm's lockdown is on ([ARCHITECTURE §3.3](./docs/ARCHITECTURE.md)).
- Any handling of AI credentials. ApplyCalm should never see them, except the token from OpenAI's Sign in with ChatGPT that it keeps for Codex, which must stay on the user's machine and go only to Codex.

A problem in an AI harness, such as Codex or Claude Code, goes to its vendor. Tell us too when it weakens ApplyCalm's lockdown.
