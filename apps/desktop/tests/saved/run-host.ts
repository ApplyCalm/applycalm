// Fills or looks at one saved form in an Electron of its own, for score.ts and for its test.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Schema } from "effect";
import type { SavedForm } from "./forms.ts";
import type { OwnForm } from "./own-forms.ts";
import type { Person } from "./person.ts";
import type { SavedServer } from "./server.ts";

const Scores = Schema.Array(
  Schema.Struct({
    label: Schema.String,
    role: Schema.String,
    asked: Schema.String,
    shows: Schema.String,
    filled: Schema.Boolean,
    answer: Schema.Unknown,
  }),
);
const Result = Schema.Struct({
  scores: Scores,
  stopped: Schema.optional(Schema.Struct({ label: Schema.String, answer: Schema.Unknown })),
});
/** What a run wrote of its form. */
export const parseResult = Schema.decodeUnknownSync(Schema.fromJsonString(Result));

/** What a run does with a form: looks at it, or fills it as a known system's or as any site's. */
export type Way = "look" | "known" | "any";

/** A form, with what is known about one of any site. */
export type Scored = SavedForm &
  Partial<Pick<OwnForm, "opens" | "presses" | "adds" | "unmarked" | "theirs" | "asks">>;

interface Run {
  readonly way: Way;
  /** The file with the form's questions, where its system gives them. */
  readonly questions: string | undefined;
  /** Where the run writes what it did. What an earlier run left there goes first. */
  readonly folder: string;
}

/** Opens `form` in an Electron of its own, and gives the file it writes its score to. */
export async function runHost(
  form: Scored,
  server: SavedServer,
  { way, questions, folder }: Run,
): Promise<string> {
  const electron: unknown = createRequire(import.meta.url)("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const result = join(folder, "score.json");
  const { opens = [], presses = [], adds = false, unmarked = false, theirs = [] } = form;
  const person: Person = { opens, presses, adds, unmarked, theirs };
  // The test of this runs in an Electron that is told to be Node, which its child must not be.
  const { ELECTRON_RUN_AS_NODE: _asNode, ...env } = process.env;
  const child = spawn(electron, [join(import.meta.dirname, "score-host.ts")], {
    stdio: ["inherit", "inherit", "pipe"],
    env: {
      ...env,
      APPLYCALM_FORM: form.address,
      ...(questions === undefined ? {} : { APPLYCALM_QUESTIONS: questions }),
      APPLYCALM_PERSON: JSON.stringify(person),
      APPLYCALM_WAY: way,
      APPLYCALM_RESULT: result,
      APPLYCALM_SAVED_PORT: String(server.port),
    },
  });
  let said = "";
  child.stderr.on("data", (words: Buffer) => {
    said += words.toString();
    process.stderr.write(words);
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  if (code !== 0) throw new Error(`score-host.ts failed on ${form.name}: ${said}`);
  return result;
}
