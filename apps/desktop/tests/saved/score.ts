// Scores ApplyCalm's fill engine on saved copies of public forms, as the owner chose on 2026-12-22:
// the required fields filled correctly, and nothing submitted. Run it by hand:
//   bun apps/desktop/tests/saved/score.ts [--save] <group or name ...>
// The groups are own, others, shapes, oracle, sap, world, greenhouse, lever and ashby.
// With --save it makes the copies that are missing, in apps/desktop/dist/saved-forms.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Schema } from "effect";
import {
  ASHBY_FORMS,
  GREENHOUSE_FORMS,
  LEVER_FORMS,
  mayCopy,
  reportsVisit,
  type SavedForm,
} from "./forms.ts";
import { OTHER_FORMS, OWN_FORMS, type OwnForm } from "./own-forms.ts";
import type { Person } from "./person.ts";
import { copyPlace, makeCopy, readCopy, type SavedServer, startSavedServer } from "./server.ts";
import { SHAPES } from "./shapes.ts";
import { ORACLE_FORMS, SAP_FORMS, WORLD_FORMS } from "./world-forms.ts";

const root = join(import.meta.dirname, "..", "..", "dist");
const copies = join(root, "saved-forms");
const asked = process.argv.slice(2);
const save = asked.includes("--save");
const names = asked.filter((one) => one !== "--save");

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
const parseResult = Schema.decodeUnknownSync(Schema.fromJsonString(Result));

/** The file with the form's questions, or nothing for a form whose page alone gives them. */
async function questionsFile({ name, questions }: SavedForm): Promise<string | undefined> {
  if (questions === undefined) return undefined;
  if (readCopy(copies, questions) === undefined) {
    if (!save) throw new Error(`No copy of ${name}. Run score.ts with --save first.`);
    await makeCopy(copies, questions, { origin: new URL(questions).origin });
  }
  return copyPlace(copies, questions);
}

/** What a run does with a form: looks at it, or fills it as a known system's or as any site's. */
type Way = "look" | "known" | "any";

/** A form, with what is known about one of any site. */
type Scored = SavedForm &
  Partial<Pick<OwnForm, "opens" | "presses" | "adds" | "unmarked" | "theirs" | "asks">>;

/** Opens `form` in an Electron of its own, and gives the file it writes its score to. */
async function runHost(form: Scored, server: SavedServer, way: Way): Promise<string> {
  const electron: unknown = createRequire(import.meta.url)("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const folder = join(root, "saved-runs", form.name);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const result = join(folder, "score.json");
  const questions = await questionsFile(form);
  const { opens = [], presses = [], adds = false, unmarked = false, theirs = [] } = form;
  const person: Person = { opens, presses, adds, unmarked, theirs };
  const child = spawn(electron, [join(import.meta.dirname, "score-host.ts")], {
    stdio: "inherit",
    env: {
      ...process.env,
      APPLYCALM_FORM: form.address,
      ...(questions === undefined ? {} : { APPLYCALM_QUESTIONS: questions }),
      APPLYCALM_PERSON: JSON.stringify(person),
      APPLYCALM_WAY: way,
      APPLYCALM_RESULT: result,
      APPLYCALM_SAVED_PORT: String(server.port),
    },
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  if (code !== 0) throw new Error(`score-host.ts failed on ${form.name}`);
  return result;
}

/**
 * Copies what the page of `form` asks for by GET as it opens, from the hosts listed for it. Nothing
 * is filled while a copy may be made, so no answer can go out in an address.
 */
async function copyOwn(form: OwnForm): Promise<void> {
  const from = (address: URL) => (form.hosts.includes(address.host) ? address.origin : undefined);
  const saving = await startSavedServer({ folder: copies, from });
  await runHost(form, saving, "look");
  await saving.close();
  const missed = [...new Set(saving.missed)];
  console.log(`${form.name}: not copied`, missed.length === 0 ? "nothing" : missed);
}

const picks = <A extends SavedForm>(system: string, forms: readonly A[]): readonly A[] =>
  forms.filter(({ name }) =>
    [system, name].some((one) => names.length === 0 || names.includes(one)),
  );
const own = [
  ...picks("own", OWN_FORMS),
  ...picks("others", OTHER_FORMS),
  ...picks("oracle", ORACLE_FORMS),
  ...picks("sap", SAP_FORMS),
  ...picks("world", WORLD_FORMS),
];
if (save) for (const form of own) await copyOwn(form);

let [filled, required] = [0, 0];
const notScored: string[] = [];

async function scoreForm(form: Scored, server: SavedServer, way: Way): Promise<void> {
  const before = server.sent.length;
  const { scores, stopped } = parseResult(readFileSync(await runHost(form, server, way), "utf8"));
  // Many sites take a file as it is chosen. This computer refuses it, so the page shows a failure.
  const tookCv = server.sent.slice(before).some(({ body }) => body.includes("cv.pdf"));
  const isFilled = (one: (typeof scores)[number]) =>
    one.filled || (one.asked === "cv.pdf" && tookCv);
  const right = scores.filter(isFilled).length;
  // Of a form of any site the run knows only what it found, so what it missed is counted by eye.
  const asks = form.asks ?? scores.length;
  if (right > asks) throw new Error(`${right} filled, and ${form.name} asks ${asks}`);
  [filled, required] = [filled + right, required + asks];
  console.log(`${form.name}: ${right} of ${asks}, with ${scores.length} found`);
  if (tookCv) console.log("  the page sent the CV on as soon as it was chosen");
  for (const one of scores.filter((each) => !isFilled(each))) console.log("  not filled", one);
  if (stopped !== undefined) console.log("  stopped at", stopped);
}

/** Scores each of `forms`. One that fails is named at the end, and the others are still scored. */
async function scoreAll(forms: readonly Scored[], server: SavedServer, way: Way): Promise<void> {
  for (const form of forms)
    await scoreForm(form, server, way).catch((cause: unknown) => {
      notScored.push(form.name);
      console.log(`${form.name}: not scored`, cause);
    });
}

const from = (address: URL) => (mayCopy(address) ? address.origin : undefined);
const known = [
  ...picks("greenhouse", GREENHOUSE_FORMS),
  ...picks("lever", LEVER_FORMS),
  ...picks("ashby", ASHBY_FORMS),
];
// No copy is made while an own form is filled, so nothing typed in it can leave this computer.
const servers = {
  any: await startSavedServer({ folder: copies }),
  known: await startSavedServer({ folder: copies, ...(save ? { from } : {}) }),
};
await scoreAll([...own, ...picks("shapes", SHAPES)], servers.any, "any");
await scoreAll(known, servers.known, "known");
const sent = Object.values(servers)
  .flatMap((server) => server.sent)
  .filter(({ address }) => !reportsVisit(address));
await Promise.all(Object.values(servers).map((server) => server.close()));
console.log(`Filled ${filled} of ${required} required fields. Sent ${sent.length} requests.`);
if (sent.length > 0) console.log(sent.map(({ method, address }) => [method, address]));
if (notScored.length > 0) console.log("Not scored:", notScored);
if (filled < required || sent.length > 0 || notScored.length > 0) process.exitCode = 1;
