// The harness ApplyCalm runs a turn on, behind one interface (ENGINEERING §2.2). Codex is the real
// one. The fake replays a fixed list of tool calls, so end-to-end tests need no AI.
import type { ToldPicture } from "@applycalm/core/attachments";
import type { Effect } from "effect";
import type { AskPerson } from "./asks.ts";
import type { ApplyCalmServer } from "./codex/lockdown.ts";
import type { Steer } from "./steer.ts";
import type { HearsUsage } from "./token-usage.ts";
import type { HearsLimits } from "./usage-limits.ts";

/** A model an agent offers the person. */
export interface ListedModel {
  readonly id: string;
  readonly name: string;
  /** The levels the agent says the model takes, none when empty, or left out when it did not say. */
  readonly reasoningEfforts?: readonly string[];
}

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
   * Hears that the turn starts: the harness took the task, or was ready and is about to get it.
   * A harness that fails before that never calls it.
   */
  readonly started?: () => void;
  /** Hears what the harness tells of the person's usage limits, from one that tells of them. */
  readonly limits?: HearsLimits;
  /** Hears what the turn used so far, from a harness that tells of it. */
  readonly usage?: HearsUsage;
  /** Gets the way to send words into the turn, from a harness that takes them while it works. */
  readonly takesWords?: (steer: Steer) => void;
  /** Shows the person what the agent asks before it acts, in a run with their own setup alone. */
  readonly asks?: AskPerson;
}

/**
 * A turn that only searches the web (ARCHITECTURE §3.3): the harness's own web search is its one
 * tool, so it has no tool server of ApplyCalm's. It comes before the site is confirmed, so it has
 * no picture either. It reads the words it starts from alone, so it takes no others while it works.
 */
export interface SearchTurn extends Omit<
  HarnessTurn,
  "server" | "pictures" | "takesWords" | "asks"
> {
  /** Hears the addresses each web search of the turn lists, as the search lists them. */
  readonly found: (addresses: readonly string[]) => Promise<void>;
}

export interface Harness<E = never> {
  /** Runs one turn to its end, and answers how it ended, such as `completed`. */
  readonly runTurn: (turn: HarnessTurn) => Effect.Effect<string, E>;
  /** Runs one search turn to its end, locked down whatever the person's own setup says. */
  readonly runSearch: (turn: SearchTurn) => Effect.Effect<string, E>;
}
