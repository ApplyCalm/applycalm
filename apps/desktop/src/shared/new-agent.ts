// A pick of an agent where no application is open yet: the page of a new one, or a CV import's.
import { Schema } from "effect";
import { type Agent, agentParts, type AgentPick } from "./job.ts";
import type { SearchAgentPick } from "./searches.ts";
import { AgentSchema } from "./settings.ts";

/** The part the person picked, and the agent the page showed, whole. */
export const NewAgentPickSchema = Schema.Struct({ shown: AgentSchema, ...agentParts });
export type NewAgentPick = typeof NewAgentPickSchema.Type;
/** The agent after such a pick, or null when the page showed an earlier one. */
export const parseNewAgent = Schema.decodeUnknownSync(Schema.NullOr(AgentSchema));

/** The calls that keep an agent the person picked. */
export interface AgentPicks {
  /**
   * Keeps the agent the person picked for an application, which its next turn runs with. New
   * applications and CV imports start with it from then on.
   */
  readonly pickJobAgent: (pick: AgentPick) => Promise<boolean>;
  /**
   * Keeps the agent picked where no application is open, for new ones and CV imports. Answers it
   * whole, or null when the picker showed an earlier one.
   */
  readonly pickNewAgent: (pick: NewAgentPick) => Promise<Agent | null>;
  /**
   * Keeps the part of the agent the person picked for a job search's new applications, or answers
   * false when the picker showed an earlier one. The applications already there keep theirs.
   */
  readonly pickSearchAgent: (pick: SearchAgentPick) => Promise<boolean>;
  /** Lets a job search follow Settings' agent again. */
  readonly dropSearchAgent: (search: string) => Promise<void>;
}
