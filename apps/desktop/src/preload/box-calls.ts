// The preload script's calls for the message box: its drafts, what a message may mention, the side
// chat the box opens, "Edit from here", which brings a message back into it, for forks and for two
// models.
import { CHANNELS } from "../shared/bridge.ts";
import type { RewindCalls } from "../shared/job-queued.ts";
import { forkCalls } from "./fork-calls.ts";
import { mentionCalls } from "./mention-calls.ts";
import { answeredTrue } from "./send.ts";
import { sideChatCalls } from "./side-chat-calls.ts";
import { stashCalls } from "./stash-calls.ts";
import { twoModelCalls } from "./two-model-calls.ts";

const rewindCalls: RewindCalls = {
  rewindJobMessage: (of) => answeredTrue(CHANNELS.rewindJobMessage, of),
};

export const boxCalls = {
  ...stashCalls,
  ...mentionCalls,
  ...sideChatCalls,
  ...rewindCalls,
  ...forkCalls,
  ...twoModelCalls,
};
