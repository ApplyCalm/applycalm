// The harness ApplyCalm runs a turn on, behind one interface (ENGINEERING §2.2). Codex is the real
// one. The fake replays a fixed list of tool calls, so end-to-end tests need no AI.
import type { Effect } from "effect";
import type { ApplyCalmServer } from "./codex/lockdown.ts";

/** One turn: ApplyCalm's prompt, the task, and the run's tool server, in a folder made for it. */
export interface HarnessTurn {
  /** A folder made for the run, never the person's home or workspace (ARCHITECTURE §3.3). */
  readonly cwd: string;
  readonly prompt: string;
  readonly compactPrompt: string;
  readonly task: string;
  readonly server: ApplyCalmServer;
  /** Keeps each answer the agent gives the person in the turn, as it gives it. */
  readonly said?: (words: string) => Promise<void>;
}

/**
 * A turn that only searches the web (ARCHITECTURE §3.3): the harness's own web search is its one
 * tool, so it has no tool server of ApplyCalm's.
 */
export interface SearchTurn extends Omit<HarnessTurn, "server"> {
  /** Hears the addresses each web search of the turn lists, as the search lists them. */
  readonly found: (addresses: readonly string[]) => Promise<void>;
}

export interface Harness<E = never> {
  /** Runs one turn to its end, and answers how it ended, such as `completed`. */
  readonly runTurn: (turn: HarnessTurn) => Effect.Effect<string, E>;
  /** Runs one search turn to its end, locked down whatever the person's own setup says. */
  readonly runSearch: (turn: SearchTurn) => Effect.Effect<string, E>;
}
