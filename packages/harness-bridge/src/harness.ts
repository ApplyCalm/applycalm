// The harness ApplyCalm runs a turn on, behind one interface (ENGINEERING §2.2). Codex is the real
// one. The fake replays a fixed list of tool calls, so end-to-end tests need no AI.
import type { ToldPicture } from "@applycalm/core/attachments";
import type { Effect } from "effect";
import type { ApplyCalmServer } from "./codex/lockdown.ts";

/** A picture the person attached to a message, as a turn's input takes it: its kind and bytes. */
export type TurnPicture = Pick<ToldPicture, "kind" | "bytes">;

/** One turn: ApplyCalm's prompt, the task, and the run's tool server, in a folder made for it. */
export interface HarnessTurn {
  /** A folder made for the run, never the person's home or workspace (ARCHITECTURE §3.3). */
  readonly cwd: string;
  readonly prompt: string;
  readonly compactPrompt: string;
  readonly task: string;
  /** The person's pictures, which follow the task. Only a turn after the site is confirmed has any. */
  readonly pictures?: readonly TurnPicture[];
  readonly server: ApplyCalmServer;
  /** Keeps each answer the agent gives the person in the turn, as it gives it. */
  readonly said?: (words: string) => Promise<void>;
  /**
   * Hears that the harness started and is about to hand the agent the task, before the agent can
   * call a tool. A harness that fails before that never calls it.
   */
  readonly started?: () => void;
}

/**
 * A turn that only searches the web (ARCHITECTURE §3.3): the harness's own web search is its one
 * tool, so it has no tool server of ApplyCalm's. It comes before the site is confirmed, so it has
 * no picture either.
 */
export interface SearchTurn extends Omit<HarnessTurn, "server" | "pictures"> {
  /** Hears the addresses each web search of the turn lists, as the search lists them. */
  readonly found: (addresses: readonly string[]) => Promise<void>;
}

export interface Harness<E = never> {
  /** Runs one turn to its end, and answers how it ended, such as `completed`. */
  readonly runTurn: (turn: HarnessTurn) => Effect.Effect<string, E>;
  /** Runs one search turn to its end, locked down whatever the person's own setup says. */
  readonly runSearch: (turn: SearchTurn) => Effect.Effect<string, E>;
}
