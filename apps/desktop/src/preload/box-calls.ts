// The preload script's calls for the message box: its drafts, what a message may mention, the side
// chat the box opens, and "Edit from here", which brings a message back into it.
import { CHANNELS } from "../shared/bridge.ts";
import type { RewindCalls } from "../shared/job-queued.ts";
import { mentionCalls } from "./mention-calls.ts";
import { answeredTrue } from "./send.ts";
import { sideChatCalls } from "./side-chat-calls.ts";
import { stashCalls } from "./stash-calls.ts";

const rewindCalls: RewindCalls = {
  rewindJobMessage: (of) => answeredTrue(CHANNELS.rewindJobMessage, of),
};

export const boxCalls = { ...stashCalls, ...mentionCalls, ...sideChatCalls, ...rewindCalls };
