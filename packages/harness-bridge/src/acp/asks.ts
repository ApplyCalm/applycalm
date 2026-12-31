// Shows the person what an agent of the Agent Client Protocol asks before it acts, in a run with
// their own setup alone (ARCHITECTURE §3.3, "User override"). It answers as T3 Code's ACP adapter
// does, with one of the agent's own options, but never with one the agent would remember. The owner
// reads every change to this file line by line (rule 28).
import { isDeepStrictEqual } from "node:util";
import type * as acp from "@agentclientprotocol/sdk";
import { ASK_ANSWER_MAX, type AskAnswer, type AskPerson, type HarnessAsk } from "../asks.ts";

const NO = "The person did not allow this. Go on without it.";
const UNANSWERED = "The person did not answer. Go on without an answer.";

/** What the person is shown for a request. */
export interface AcpCard {
  readonly ask: HarnessAsk;
  /** Whether a yes still does what the card said, where that can change while it waits. */
  readonly stands?: () => boolean;
  /** The card shows the whole call, so another request for the same one asks nothing new. */
  readonly wholeCall?: true;
  /** For a card with one question, the agent's option that each label stands for. */
  readonly picks?: ReadonlyMap<string, string>;
}

/** What the agent said of a call before it asked, for one that asks by the call's id alone. */
export interface Told {
  readonly rawInput?: unknown;
  readonly _meta?: acp.ToolCallUpdate["_meta"] | undefined;
}

/** What is known of a request beside its call. */
export interface Around {
  readonly request: acp.RequestPermissionRequest;
  readonly told: Told;
  /** Whether the person has said yes to the call `id` in this turn. */
  readonly wasAllowed: (id: string) => boolean;
}

/** The card for a call, the words the agent hears with a no at once, or nothing for a yes at once. */
export type CardOf = (call: acp.ToolCallUpdate, around: Around) => AcpCard | string | undefined;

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

/**
 * The options of a request as the choices of one question, or nothing where the person could not
 * tell them apart. One the agent would remember is no choice here.
 */
export function choiceCard(
  { toolCall, options }: acp.RequestPermissionRequest,
  question = toolCall.title ?? "",
): AcpCard | undefined {
  const once = options.filter(({ kind }) => kind === "allow_once" || kind === "reject_once");
  const picks = new Map(once.map(({ name, optionId }) => [name.trim() || optionId, optionId]));
  const labels = [...picks.keys()];
  const isShort = labels.every((label) => label.length <= ASK_ANSWER_MAX);
  if (question.trim() === "" || labels.length === 0 || labels.length !== once.length || !isShort)
    return undefined;
  const choices = labels.map((label) => ({ label, description: "" }));
  const asked = { id: toolCall.toolCallId, header: "", question, options: choices, other: false };
  return { ask: { kind: "questions", questions: [asked] }, picks };
}

/** Asks `person`, where a card that fails and a yes that no longer stands are each a no. */
async function answerTo(person: AskPerson | undefined, card: AcpCard, gone: AbortSignal) {
  const { ask, stands = () => true } = card;
  const no: AskAnswer = { allowed: false };
  const given = (await person?.(ask, gone, stands).catch(() => no)) ?? no;
  return given.allowed && !stands() ? no : given;
}

/** What the agent tells of its calls, and those the person said yes to. */
function callsHeard() {
  // The cards the person allowed, by their call: an agent can ask once for the place a call reaches
  // and once for the call, in the same words.
  const cards = new Map<string, AcpCard>();
  const allowed = new Set<string>();
  const told = new Map<string, Told>();
  const heard = (update: acp.SessionUpdate) => {
    if (update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update") return;
    const { toolCallId: id, status, rawInput, _meta: meta } = update;
    const { rawInput: input, _meta: before } = told.get(id) ?? {};
    told.set(id, { rawInput: rawInput ?? input, _meta: meta ?? before });
    if (status !== "completed" && status !== "failed") return;
    cards.delete(id);
    told.delete(id);
  };
  return {
    cards,
    told: (id: string): Told => told.get(id) ?? {},
    wasAllowed: (id: string) => allowed.has(id),
    allow(id: string, card: AcpCard) {
      cards.set(id, card);
      allowed.add(id);
    },
    heard,
  };
}

type Decided = { readonly picked: string } | { readonly no: string };

/**
 * Answers the requests of one turn by `person`, with the card that `cardOf` makes of each. `tells`
 * gives an agent the words of a no with it, where it reads them there.
 */
export function acpAsks(
  person: AskPerson | undefined,
  cardOf: CardOf,
  tells?: (why: string) => Record<string, unknown>,
): AcpAsks {
  const calls = callsHeard();
  let why: string | undefined;

  const decided = async (
    request: acp.RequestPermissionRequest,
    once: string,
    gone: AbortSignal,
  ): Promise<Decided> => {
    const { toolCall } = request;
    const { toolCallId: id } = toolCall;
    const around = { request, told: calls.told(id), wasAllowed: calls.wasAllowed };
    const card = cardOf(toolCall, around);
    if (card === undefined) return { picked: once };
    if (typeof card === "string") return { no: card };
    const before = card.wholeCall === true ? calls.cards.get(id) : undefined;
    // What the first card said has to hold still, as the agent may act on what it read back then.
    if (before && isDeepStrictEqual(before.ask, card.ask) && (before.stands?.() ?? true))
      return { picked: once };
    const given = await answerTo(person, card, gone);
    if (card.picks !== undefined) {
      const [label = ""] = given.allowed ? Object.values(given.answers ?? {}) : [];
      const picked = card.picks.get(label);
      return picked === undefined ? { no: UNANSWERED } : { picked };
    }
    if (!given.allowed) return { no: NO };
    calls.allow(id, card);
    return { picked: once };
  };

  return {
    async answer(request, gone) {
      const optionOf = (kind: acp.PermissionOptionKind) =>
        request.options.find((option) => option.kind === kind)?.optionId;
      const once = optionOf("allow_once");
      const end = once === undefined ? { no: NO } : await decided(request, once, gone);
      if ("picked" in end) return { outcome: { outcome: "selected", optionId: end.picked } };
      // One the agent took back got no answer, so it says nothing of why the turn ended.
      if (!gone.aborted) why = end.no;
      const optionId = optionOf("reject_once");
      if (optionId === undefined) return { outcome: { outcome: "cancelled" } };
      const words = tells === undefined ? {} : { _meta: tells(end.no) };
      return { outcome: { outcome: "selected", optionId }, ...words };
    },
    heard: calls.heard,
    refused() {
      const words = why;
      why = undefined;
      return words;
    },
  };
}
