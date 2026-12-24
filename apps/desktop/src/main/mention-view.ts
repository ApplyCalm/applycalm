// What the message box shows of what a message may mention, from the same reads the agent's turn
// makes, so the person sees what goes (job-mentions.ts).
import { ApplicationStatus } from "@applycalm/core/applications";
import type { Mention } from "@applycalm/core/mentions";
import { Schema } from "effect";
import type { MentionAsk, ShownFacts } from "../shared/mentions.ts";
import { listedStatus } from "./applications-view.ts";
import { offeredMentions, toldMention } from "./job-mentions.ts";
import type { Workspace } from "./workspace.ts";

// The words for the agent hold a status as text.
const statusOf = Schema.decodeUnknownSync(ApplicationStatus);

export function mentionView(workspace: Workspace) {
  return {
    offered: async (application: string): Promise<readonly Mention[]> => {
      const { applications, entries } = await offeredMentions(workspace, Number(application));
      return [
        ...applications.map(({ id, roleTitle: title, company: org }) => {
          return { kind: "application" as const, id, title, org };
        }),
        ...entries.map(({ id, title, org }) => ({ kind: "entry" as const, id, title, org })),
      ];
    },
    facts: async ({ application, mention }: MentionAsk): Promise<ShownFacts> => {
      const told = await toldMention(workspace, Number(application), mention);
      if ("gone" in told) return told;
      return told.source === "profile"
        ? told
        : { ...told, status: listedStatus(statusOf(told.status)) };
    },
  };
}
