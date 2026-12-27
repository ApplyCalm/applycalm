// A pick of an agent where no application is open yet: the page of a new one, or a CV import's.
import { Schema } from "effect";
import { agentParts } from "./job.ts";
import { AgentSchema } from "./settings.ts";

/** The part the person picked, and the agent the page showed, whole. */
export const NewAgentPickSchema = Schema.Struct({ shown: AgentSchema, ...agentParts });
export type NewAgentPick = typeof NewAgentPickSchema.Type;
/** The agent after such a pick, or null when the page showed an earlier one. */
export const parseNewAgent = Schema.decodeUnknownSync(Schema.NullOr(AgentSchema));
