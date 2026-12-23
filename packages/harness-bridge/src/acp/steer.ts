// How an agent takes the person's words while it works, as T3 Code steers Antigravity and Kiro. The
// Agent Client Protocol has no request for it, so each agent has a way of its own.
import { setTimeout as wait } from "node:timers/promises";
import * as acp from "@agentclientprotocol/sdk";
import { Option, Schema } from "effect";
import { type Steer, steersOf } from "../steer.ts";

/** By a second prompt while the first is at work, or by Kiro's own request. */
export type SteersBy = "prompt" | "kiro";

/** What a turn asks its agent for, each ended by the stop of the turn. */
export interface Asks {
  readonly prompt: (words: string) => Promise<acp.PromptResponse>;
  readonly request: (method: string, params: { message: string }) => Promise<unknown>;
}

interface AcpSteers {
  readonly open: () => void;
  readonly hear: (update: acp.SessionUpdate) => void;
  /** Waits until the agent is done with the words it was sent, and how its work on them ended. */
  readonly settled: () => Promise<acp.StopReason>;
  readonly end: () => void;
}
type TakesWords = ((steer: Steer) => void) | undefined;

const REPLIES = ["agent_message_chunk", "agent_thought_chunk", "tool_call"];

/** Words sent as a prompt, until it ends. */
interface Sent {
  /** Whether the reply at work as the words came is over. */
  after: boolean;
  /** When the next reply began, the first that can have the words. */
  at?: number;
}

// Antigravity ends the reply at work and then reads the words. It ends each reply with its usage. It
// takes prompts in any order, as T3 Code notes, so only the end of their own shows words were read.
function byPrompt(asks: Asks, takesWords: TakesWords): AcpSteers {
  const prompts = new Set<Promise<unknown>>();
  const sent = new Set<Sent>();
  // The agent is at work on the task from the start, so its first reply is to that.
  let replying = true;
  let ended: acp.StopReason = "end_turn";
  let gone: unknown;
  const steers = steersOf(takesWords, async (id, words) => {
    const one: Sent = { after: !replying };
    sent.add(one);
    const prompt = asks.prompt(words);
    prompts.add(prompt);
    try {
      const { stopReason } = await prompt;
      if (stopReason === "end_turn") steers.read(id, one.at);
      // Words cancelled unread wait for the next turn, and leave this one as it ended.
      else if (stopReason !== "cancelled") ended = stopReason;
      steers.dropped(id);
    } catch (error) {
      // An agent that turns the words down goes on with the turn. One that is gone ended it.
      if (!(error instanceof acp.RequestError)) gone ??= error;
      throw error;
    } finally {
      prompts.delete(prompt);
      sent.delete(one);
    }
  });
  return {
    ...steers,
    hear({ sessionUpdate }) {
      if (REPLIES.includes(sessionUpdate)) {
        replying = true;
        for (const one of sent) if (one.after) one.at ??= Date.now();
      }
      if (sessionUpdate !== "usage_update") return;
      replying = false;
      for (const one of sent) one.after = true;
    },
    async settled() {
      while (prompts.size > 0) await Promise.allSettled(prompts);
      if (gone !== undefined) throw gone;
      return ended;
    },
  };
}

/** How long a turn that ended waits for Kiro's answer about words it was sent. */
const ANSWER_MS = 2000;

const queued = Schema.decodeUnknownSync(
  Schema.Struct({ queued: Schema.Literal(true), messageId: Schema.String }),
);
const Injected = Schema.Struct({
  kiro: Schema.Struct({ kind: Schema.Literal("steering_injected"), messageId: Schema.String }),
});
const injected = Schema.decodeUnknownOption(Injected);

// Kiro queues the words under an id of its own, and names it once the agent reads them. It can name
// it before it answers the request.
function byKiro(asks: Asks, takesWords: TakesWords): AcpSteers {
  const ids = new Map<string, string>();
  const early = new Map<string, number>();
  const asked: Promise<unknown>[] = [];
  const steers = steersOf(takesWords, async (id, message) => {
    const request = asks.request("_session/steer", { message });
    asked.push(request);
    const { messageId } = queued(await request);
    const at = early.get(messageId);
    if (at === undefined) ids.set(messageId, id);
    else steers.read(id, at);
  });
  return {
    ...steers,
    hear(update) {
      if (update.sessionUpdate !== "session_info_update") return;
      const { _meta: meta } = update;
      const read = Option.getOrUndefined(injected(meta))?.kiro.messageId;
      if (read === undefined) return;
      const id = ids.get(read);
      if (id === undefined) early.set(read, Date.now());
      else steers.read(id);
    },
    // Words Kiro has not read when the turn ends stay queued in ApplyCalm. Only the answer to a
    // request says which words it named as read, so one still on its way gets a moment to come.
    async settled() {
      await Promise.race([Promise.allSettled(asked), wait(ANSWER_MS, undefined, { ref: false })]);
      return "end_turn";
    },
  };
}

export const acpSteers = (by: SteersBy, asks: Asks, takesWords: TakesWords) =>
  by === "kiro" ? byKiro(asks, takesWords) : byPrompt(asks, takesWords);
