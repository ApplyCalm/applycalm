import type { BrowserWindow } from "electron";
import { ApplicationIdSchema } from "../shared/job.ts";
import { MENTION_CHANNELS, MentionAskSchema } from "../shared/mentions.ts";
import { handle } from "./ipc.ts";
import type { JobServices } from "./job-ipc.ts";
import { mentionView } from "./mention-view.ts";

export function serveMentions(
  window: BrowserWindow,
  { workspace }: Pick<JobServices, "workspace">,
): void {
  const view = mentionView(workspace);
  handle(window, MENTION_CHANNELS.offered, ApplicationIdSchema, view.offered);
  handle(window, MENTION_CHANNELS.facts, MentionAskSchema, view.facts);
}
