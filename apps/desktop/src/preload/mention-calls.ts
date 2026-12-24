// The preload script's calls for what a message may mention.
import { ipcRenderer } from "electron";
import {
  MENTION_CHANNELS,
  type MentionCalls,
  parseMentions,
  parseShownFacts,
} from "../shared/mentions.ts";

export const mentionCalls: MentionCalls = {
  offeredMentions: async (application) =>
    parseMentions(await ipcRenderer.invoke(MENTION_CHANNELS.offered, application)),
  mentionFacts: async (ask) =>
    parseShownFacts(await ipcRenderer.invoke(MENTION_CHANNELS.facts, ask)),
};
