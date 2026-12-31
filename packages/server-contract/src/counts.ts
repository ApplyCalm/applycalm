// What one day of use comes to, for a person who turned the counts on. Whole numbers and words of
// fixed lists, so no name, company, answer or link fits in. A new field needs the words of Settings
// and PRIVACY.md too.
import { Schema } from "effect";

/** More in one day is no person's work, and would drown the sums. */
const MOST = 10_000;
const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: MOST }));

/** A day that is in no calendar, such as 30 February, comes back as another one or as none. */
const isDay = (day: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/u.test(day) && (new Date(`${day}T00:00:00Z`).toJSON() ?? "").startsWith(day);

/** The AI tools that the desktop app works with, by the names the app gives them. */
export const Tool = Schema.Literals([
  "codex",
  "opencode",
  "pi",
  "claude",
  "antigravity",
  "grok",
  "kiro",
]);

/** The app's own version, such as 0.3.1 or 0.4.0-beta.2. */
const Version = Schema.String.check(
  Schema.isPattern(/^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[a-z]{1,10}\.\d{1,5})?$/u),
);

/**
 * It has no mark of the computer or the person, so nothing in it ties one day to another. `first`
 * says in place of that whether this is the computer's first day of use since the person turned the
 * counts on, and the first in its month and in its week, which begins on Monday.
 */
export const DayOfUse = Schema.Struct({
  /** By the clock of the computer, which sends it once the day is over. */
  day: Schema.String.check(Schema.makeFilter(isDay)),
  /** The version that ran that day. A later one can send it. */
  version: Version,
  first: Schema.Struct({ ever: Schema.Boolean, month: Schema.Boolean, week: Schema.Boolean }),
  system: Schema.Literals(["mac", "windows", "linux"]),
  /** The language of the app. */
  language: Schema.Literals(["ar", "en"]),
  /** The tools whose agent worked that day. */
  tools: Schema.Array(Tool).check(Schema.isUnique()),
  /** Whether a phone is paired with the app. */
  phone: Schema.Boolean,
  applications: Schema.Struct({
    started: Count,
    /** Those the person said they sent. */
    sent: Count,
  }),
  /** The saved searches for jobs that ran, each once. */
  searches: Count,
  /** The turns of the agent, by how each ended. */
  turns: Schema.Struct({
    done: Count,
    /** The person stopped it. */
    stopped: Count,
    failed: Schema.Struct({
      /** The usage limit of the AI account was reached. */
      limit: Count,
      signedOut: Count,
      /** Any other failure, and a turn that was cut off, as when the app closed. */
      other: Count,
    }),
  }),
});
