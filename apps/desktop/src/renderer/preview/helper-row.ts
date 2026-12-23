import type { Helper } from "../../shared/helpers.ts";
import type { AgentWords } from "./model.ts";

/** A helper: its task, how it stands and for how long, and the answer it ended with. */
export interface HelperRow {
  readonly id: number;
  /** The person asked it, by a model they named in the message box. */
  readonly forPerson?: true;
  /** Left out for a helper from before the app kept what it was asked. */
  readonly task?: string;
  /** The agent that did it, left out for a helper from before the app kept that. */
  readonly agent?: AgentWords;
  readonly state: Helper["state"];
  readonly sends?: Helper["sends"];
  /** Null for one that never started or whose end is not known, or while the page can't read what the app keeps. */
  readonly seconds: number | null;
  /** Why a failed one failed, where the app kept it. */
  readonly why?: NonNullable<Helper["why"]>;
  readonly result?: string;
}
