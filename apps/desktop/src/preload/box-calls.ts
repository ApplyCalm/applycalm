// The preload script's calls for the message box: its drafts, and what a message may mention.
import { mentionCalls } from "./mention-calls.ts";
import { stashCalls } from "./stash-calls.ts";

export const boxCalls = { ...stashCalls, ...mentionCalls };
