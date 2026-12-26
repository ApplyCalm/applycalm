// The accounts Maya added to providers other than Codex, each with a tool of its own.
import type { ProvidersOverview } from "../../../shared/providers.ts";
import type { Settings } from "../../../shared/settings.ts";
import { PROVIDERS } from "./providers.ts";

export const CLAUDE_WORK = "claude-7c2e9a41-5d3b-4f68-8b1a-0e6f4c9d2a75";

export const SETUPS: NonNullable<Settings["setups"]> = [
  {
    id: CLAUDE_WORK,
    name: "Work",
    colour: "teal",
    tool: {
      home: "/Users/maya/claude-work",
      models: [
        { id: "claude/sample-long-context", name: "Long context" },
        { id: "claude/sample-preview-2026" },
      ],
    },
  },
];

/** Maya's providers with the same Claude Code found for the account she added. */
export const WITH_SETUPS: ProvidersOverview = {
  ...PROVIDERS,
  providers: PROVIDERS.providers.flatMap((each) =>
    each.id === "claude" ? [each, { ...each, account: CLAUDE_WORK }] : [each],
  ),
};
