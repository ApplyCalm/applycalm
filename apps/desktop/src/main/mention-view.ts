// What the message box shows of what a message may mention, from the same reads the agent's turn
// makes, so the person sees what goes (job-mentions.ts).
import { ApplicationStatus } from "@applycalm/core/applications";
import { takesPictures } from "@applycalm/core/attachments";
import { mentionFacts } from "@applycalm/core/mention-facts";
import { marker } from "@applycalm/core/mention-marks";
import type { Mention } from "@applycalm/core/mentions";
import { Effect, Schema } from "effect";
import type { MentionAsk, ShownFacts } from "../shared/mentions.ts";
import { listedStatus } from "./applications-view.ts";
import { offeredMentions, toldMention } from "./job-mentions.ts";
import type { Workspace } from "./workspace.ts";

// The words for the agent hold a status as text.
const statusOf = Schema.decodeUnknownSync(ApplicationStatus);

/** What keeps every fact of `mention` from the agent, whatever they are. */
const stopOf = (application: number, mention: Mention) =>
  Effect.gen(function* () {
    if ((yield* marker)(mention).deleted) return "deleted" as const;
    // No mention goes before the person confirmed the site, nor once they took it back.
    return (yield* takesPictures(application)) ? undefined : ("site" as const);
  });

/** Why there are no facts of a `mention` nothing else stops. */
const whyGone = (application: number, mention: Mention) =>
  mentionFacts(application, mention).pipe(
    Effect.map((found) => (found === undefined ? ("renamed" as const) : ("private" as const))),
  );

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
      const here = Number(application);
      const told = await toldMention(workspace, here, mention);
      const why = await workspace(stopOf(here, mention));
      if (why !== undefined) return { source: told.source, gone: true, why };
      if ("gone" in told) return { ...told, why: await workspace(whyGone(here, mention)) };
      return told.source === "profile"
        ? told
        : { ...told, status: listedStatus(statusOf(told.status)) };
    },
  };
}
