// Shows the person what an agent of the Agent Client Protocol asks before it acts, in a run with
// their own setup alone (ARCHITECTURE §3.3, "User override"). It answers as T3 Code's ACP adapter
// does, with one of the agent's own options, but never with one the agent would remember. The owner
// reads every change to this file line by line (rule 28).
import { isDeepStrictEqual } from "node:util";
import type * as acp from "@agentclientprotocol/sdk";
import type { AskAnswer, AskPerson, HarnessAsk } from "../asks.ts";

const NO = "The person did not allow this. Go on without it.";

/** What the person is shown for a request. */
export interface AcpCard {
  readonly ask: HarnessAsk;
  /** Whether a yes still does what the card said, where that can change while it waits. */
  readonly stands?: () => boolean;
  /** The card shows the whole call, so another request for the same one asks nothing new. */
  readonly wholeCall?: true;
}

/** The card for a call, the words the agent hears with a no at once, or nothing for a yes at once. */
export type CardOf = (call: acp.ToolCallUpdate) => AcpCard | string | undefined;

export interface AcpAsks {
  /** What the agent hears for a request. `gone` aborts when it waits for no answer now. */
  readonly answer: (
    request: acp.RequestPermissionRequest,
    gone: AbortSignal,
  ) => Promise<acp.RequestPermissionResponse>;
  /** Hears what the agent does, as a yes to a call ends with that call. */
  readonly heard: (update: acp.SessionUpdate) => void;
  /** Why the last no since this was asked was one, for an agent whose turn ends with it. */
  readonly refused: () => string | undefined;
}

/** Asks `person`, where a card that fails and a yes that no longer stands are each a no. */
async function allows(person: AskPerson | undefined, card: AcpCard, gone: AbortSignal) {
  const { ask, stands = () => true } = card;
  const no: AskAnswer = { allowed: false };
  const given = (await person?.(ask, gone, stands).catch(() => no)) ?? no;
  return given.allowed && stands();
}

/** Answers the requests of one turn by `person`, with the card that `cardOf` makes of each. */
export function acpAsks(person: AskPerson | undefined, cardOf: CardOf): AcpAsks {
  // The cards the person allowed, by their call: an agent can ask once for the place a call reaches
  // and once for the call, in the same words.
  const allowed = new Map<string, AcpCard>();
  let why: string | undefined;

  const wordsOfNo = async (call: acp.ToolCallUpdate, gone: AbortSignal) => {
    const card = cardOf(call);
    if (card === undefined || typeof card === "string") return card;
    const { toolCallId: id } = call;
    const before = card.wholeCall === true ? allowed.get(id) : undefined;
    // What the first card said has to hold still, as the agent may act on what it read back then.
    if (before && isDeepStrictEqual(before.ask, card.ask) && (before.stands?.() ?? true))
      return undefined;
    if (!(await allows(person, card, gone))) return NO;
    allowed.set(id, card);
    return undefined;
  };

  return {
    async answer({ toolCall, options }, gone) {
      const optionOf = (kind: acp.PermissionOptionKind) =>
        options.find((option) => option.kind === kind)?.optionId;
      const once = optionOf("allow_once");
      const no = once === undefined ? NO : await wordsOfNo(toolCall, gone);
      // One the agent took back got no answer, so it says nothing of why the turn ended.
      if (no !== undefined && !gone.aborted) why = no;
      const optionId = no === undefined ? once : optionOf("reject_once");
      return {
        outcome:
          optionId === undefined ? { outcome: "cancelled" } : { outcome: "selected", optionId },
      };
    },
    heard(update) {
      if (update.sessionUpdate !== "tool_call_update") return;
      if (update.status === "completed" || update.status === "failed")
        allowed.delete(update.toolCallId);
    },
    refused() {
      const words = why;
      why = undefined;
      return words;
    },
  };
}
