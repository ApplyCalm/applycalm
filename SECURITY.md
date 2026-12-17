# Security policy

ApplyCalm has no release yet. This policy covers the code on the `main` branch.

## Report a problem privately

Open the repository's **Security** tab and choose **Report a vulnerability**. GitHub sends the report to the maintainer only. Do not open a public issue or a pull request for a security problem.

Include the steps that reproduce it, what you expected and what happened. You get a first answer within seven days.

## What counts

- Any way the agent can submit an application. The user alone presses Submit ([ARCHITECTURE §4](./docs/ARCHITECTURE.md)).
- Any way page content or a tool result gives the agent a capability it should not have.
- Personal data typed into, or sent to, a site the user did not confirm, or sent anywhere other than the AI provider the user chose.
- File access outside the application's folder.
- A harness that keeps its own shell, file or network tools while ApplyCalm's lockdown is on ([ARCHITECTURE §3.3](./docs/ARCHITECTURE.md)).
- Any handling of AI credentials outside the two Codex sign-in methods in [ARCHITECTURE §3.4](./docs/ARCHITECTURE.md). Report it if ApplyCalm sends a ChatGPT token or OpenAI API key anywhere except to Codex, or keeps a separate copy of the key.

A problem in an AI harness, such as Codex or Claude Code, goes to its vendor. Tell us too when it weakens ApplyCalm's lockdown.
