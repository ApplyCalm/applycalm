// Job searches: named groups that hold applications, as T3 Code's projects hold threads
// (T3_FEATURES §1).
import { Schema } from "effect";
import { agentParts, ApplicationIdSchema, PickedAgentSchema } from "./job.ts";

/**
 * What a look for jobs does now or how its last work ended: with new jobs or `none`, with jobs
 * `compared`, with `pages` of a web search or `noPages`, at a question to the person, or `cut`
 * early. `ended` is one with nothing to tell.
 */
export const LookNowSchema = Schema.Literals([
  "searching",
  "reading",
  "comparing",
  "found",
  "compared",
  "none",
  "pages",
  "noPages",
  "asks",
  "cut",
  "ended",
]);
export type LookNow = typeof LookNowSchema.Type;

export const SEARCH_NAME_MAX = 80;
export const SearchIdSchema = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));

const SavedSearchSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  /** The agent its new applications start with. */
  agent: PickedAgentSchema,
  /** Whether the person picked that agent for it. Without a pick it is Settings' agent. */
  ownAgent: Schema.Boolean,
  /** Its look for jobs, or null for one that only holds applications. */
  look: Schema.NullOr(
    Schema.Struct({
      now: LookNowSchema,
      jobs: Schema.Int,
      /** How many jobs or pages its last work found, or how many jobs it compared. */
      about: Schema.Int,
      /** Whether the reading of its list stopped before the end, for no press of the person's. */
      early: Schema.Boolean,
      /** When it last read a page, or searched the web where it read none yet. */
      lookedAt: Schema.NullOr(Schema.String),
      endedAt: Schema.NullOr(Schema.String),
    }),
  ),
});
export type SavedSearch = typeof SavedSearchSchema.Type;
/** Every search, in the person's order. */
export const parseSavedSearches = Schema.decodeUnknownSync(Schema.Array(SavedSearchSchema));
export const parseSearchId = Schema.decodeUnknownSync(SearchIdSchema);

/** A search's id as storage knows it, or null for no search. */
export const searchNumber = (id: string | null): number | null => (id === null ? null : Number(id));

/** A name as the person typed it, without the spaces around it. */
export const SearchNameSchema = Schema.Trim.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(SEARCH_NAME_MAX),
);

/** The part of the agent the person picked for a search's new applications. */
export const SearchAgentPickSchema = Schema.Struct({ search: SearchIdSchema, ...agentParts });
export type SearchAgentPick = typeof SearchAgentPickSchema.Type;

export const RenameSearchSchema = Schema.Struct({ search: SearchIdSchema, name: SearchNameSchema });
export type RenameSearch = typeof RenameSearchSchema.Type;

/** Moves a search to just before another, or after every other when `before` is null. */
export const MoveSearchSchema = Schema.Struct({
  search: SearchIdSchema,
  before: Schema.NullOr(SearchIdSchema),
});
export type MoveSearch = typeof MoveSearchSchema.Type;

/** Puts an application in a search, out of any other, or in none when `search` is null. */
export const PutInSearchSchema = Schema.Struct({
  application: ApplicationIdSchema,
  search: Schema.NullOr(SearchIdSchema),
});
export type PutInSearch = typeof PutInSearchSchema.Type;

/** The name with the site its list is from, which tells two searches of one name apart. */
export const nameWithSite = (name: string, site: string): string =>
  `${name.slice(0, Math.max(0, SEARCH_NAME_MAX - site.length - 3)).trim()} · ${site}`
    .slice(0, SEARCH_NAME_MAX)
    .trim();

/** What a search is called: the person's wishes, or its first page's title or site. */
export function searchNameOf(wishes: readonly string[], title = "", site = ""): string {
  const comma = wishes.some((wish) => /\p{Script=Arabic}/u.test(wish)) ? "، " : ", ";
  const name = wishes.join(comma).trim() || title.trim() || site;
  return name.slice(0, SEARCH_NAME_MAX).trim();
}
