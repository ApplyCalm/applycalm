# Skills for every agent

Codex and Gemini CLI read skills from this folder. Claude Code uses the copies installed on the machine, except `pstack-unslop`, which it reads here because it cannot call the installed one. `AGENTS.md` says when to use each one.

| Folder           | Source                                                                                            | Version                                                                                                       | Licence   |
| :--------------- | :------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------ | :-------- |
| `humanizer/`     | [blader/humanizer](https://github.com/blader/humanizer), by Siqi Chen                             | 4.0.0, with the changes its changelog lists under "Unreleased". Copied from the installed skill on 2026-11-30 | MIT       |
| `pstack-unslop/` | The `unslop` skill of [pstack](https://github.com/cursor/plugins/tree/main/pstack), by Lauren Tan | 0.15.48                                                                                                       | MIT       |
| `unslop/`        | [heydamir/unslop](https://github.com/heydamir/unslop), by Damir Sokolovsky                        | Commit `620163eedb35`                                                                                         | CC BY 4.0 |

Each folder keeps its own licence file.

## Changes from the published skills

- The files are byte for byte as published, apart from the three changes below. The formatter skips these folders ([CHECKS](../../docs/CHECKS.md)), because it would renumber pstack's rules.
- pstack's skill is named `unslop`, the same as Damir Sokolovsky's. Its copy is named `pstack-unslop`, in its folder name and in the `name` line of its `SKILL.md`.
- `unslop/` has no `scripts/` folder. Its three JavaScript helpers break the repository's rule that all code is TypeScript. Without them an agent cannot save a live page with `snapshot.mjs` or render the before-and-after video with `story.mjs`.
- The two steps of `unslop/SKILL.md` that run those scripts end with a note: the script is missing from this copy, and what to do instead. An agent reads `SKILL.md`, not this file. The owner approved the notes on 2026-11-30, after CodeRabbit's review of pull request 3.

`ui-ux-pro-max` has no copy here. It is a search tool written in Python, and its instructions do nothing without the scripts.
