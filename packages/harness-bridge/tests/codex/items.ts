// The items Codex sends in a turn of the recorded locked turn, for the session's tests.
// The turn and thread of the recording.
const TURN = "01a29fb7-918e-7680-9b80-664318270cfc";
const THREAD_ID = "01a29fb7-9160-73e2-ad7a-bd4b0cb8da42";

/**
 * An agent's message as Codex 0.173.0 sends it once the item completes, in the shape the lockdown
 * spike's wire log holds (spikes/codex-lockdown/runs/cancel/logs/app-server-wire.jsonl).
 */
export const message = (id: string, text: string, phase: string | null, turnId = TURN) => ({
  from: "codex" as const,
  message: {
    method: "item/completed",
    params: {
      item: {
        type: "agentMessage",
        moderation: null,
        id,
        text,
        phase,
        memoryCitation: null,
        delivery: null,
        questions: null,
        startedAtMs: 1796185570000,
        completedAtMs: 1796185570000,
      },
      threadId: THREAD_ID,
      turnId,
      contentTokenCount: null,
      completedAtMs: 1796185570000,
    },
  },
});

const SEARCHED = { type: "search", query: "made-up company support engineer", queries: null };

/**
 * A call of Codex 0.174.0's web search as Codex sends it once it completes, with the `results`
 * the search service gave. Its `action` says what the call did, and null says Codex named none.
 */
export const search = (results: unknown, turnId = TURN, action: unknown = SEARCHED) => ({
  from: "codex" as const,
  message: {
    method: "item/completed",
    params: {
      item: {
        type: "webSearch",
        id: "call_1",
        query: "made-up company support engineer",
        action,
        results,
        startedAtMs: 1796185570000,
        completedAtMs: 1796185570000,
      },
      threadId: THREAD_ID,
      turnId,
      startedAtMs: 1796185570000,
    },
  },
});

/**
 * Codex's word that a turn met an error, in the shape the lockdown spike's wire log holds
 * (spikes/codex-lockdown/runs/locked/logs/app-server-wire.jsonl). `willRetry` says Codex tries
 * again, and false says the turn ends.
 */
export const codexError = (
  error: { readonly message: string; readonly additionalDetails: string | null },
  willRetry: boolean,
  turnId = TURN,
) => ({
  from: "codex" as const,
  message: {
    method: "error",
    params: {
      error: { ...error, codexErrorInfo: null, misalignment: null },
      willRetry,
      threadId: THREAD_ID,
      turnId,
    },
  },
});
