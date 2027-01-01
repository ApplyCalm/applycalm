// The tools that read My profile (ARCHITECTURE §3.6). A change here is the owner's to read line
// by line (AGENTS.md, rule 28).
import { listEntries, loadProfile, Profile, StoredEntry } from "@applycalm/core/profile";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";
import { LONG_RESULT } from "./long-result.ts";
import { byWords } from "./word-search.ts";

/** Why a tool could not answer, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

const ProfileGet = Tool.make("ac_profile_get", {
  description:
    "The person's contact details, headline, notice period, languages, links, right to work and preferences, as they saved them in My profile. Fails when they have saved none yet: then ask the person, and never guess.",
  parameters: Tool.EmptyParams,
  success: Profile,
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Meta, LONG_RESULT)
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

const ExperienceSearch = Tool.make("ac_experience_search", {
  description:
    "Search the person's verified experience entries: jobs, projects, achievements, education and certifications. Matches any word of the query in an entry's company, title, bullets or skills, the entry with the most words first. An empty query lists every entry. Cite an entry by its id.",
  parameters: Schema.Struct({ query: Schema.String.check(Schema.isMaxLength(500)) }),
  success: Schema.Struct({ entries: Schema.Array(StoredEntry) }),
})
  .annotate(Tool.Meta, LONG_RESULT)
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const ProfileToolkit = Toolkit.make(ProfileGet, ExperienceSearch);

/** The words of an entry that a search reads. */
const wordsOf = ({ org, title, bullets, skills }: StoredEntry) =>
  [org, title, ...bullets, ...skills].join(" ");

/** The handlers, on the workspace's SQLite file the server opened when it started. */
export const profileHandlers = ProfileToolkit.toLayer(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const read = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
      Effect.orDie(Effect.provideService(effect, SqlClient.SqlClient, sql));
    return {
      ac_profile_get: () =>
        Effect.gen(function* () {
          const saved = yield* read(loadProfile);
          if (saved === undefined)
            return yield* Effect.fail({ message: "The person has not saved a profile yet." });
          const { updatedAt: _updatedAt, ...profile } = saved;
          return profile;
        }),
      ac_experience_search: ({ query }) =>
        Effect.map(read(listEntries), (entries) => ({ entries: byWords(entries, query, wordsOf) })),
    };
  }),
);
