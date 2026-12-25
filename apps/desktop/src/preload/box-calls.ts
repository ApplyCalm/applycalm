// The preload script's calls for the message box: its drafts, what a message may mention, and the
// side chat the box opens.
import { mentionCalls } from "./mention-calls.ts";
import { sideChatCalls } from "./side-chat-calls.ts";
import { stashCalls } from "./stash-calls.ts";

export const boxCalls = { ...stashCalls, ...mentionCalls, ...sideChatCalls };
