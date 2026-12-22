// Scores ApplyCalm's fill engine on saved copies of ten public Greenhouse forms, as the owner chose
// on 2026-12-22: the required fields filled correctly, and nothing submitted. Run it by hand:
//   bun apps/desktop/tests/saved/score.ts [--save] [name ...]
// With --save it makes the copies that are missing, in apps/desktop/dist/saved-forms.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Schema } from "effect";
import {
  COPIED_HOSTS,
  GREENHOUSE_FORMS,
  questionsOf,
  type SavedForm,
  VISIT_HOST,
} from "./forms.ts";
import { copyPlace, makeCopy, readCopy, type SavedServer, startSavedServer } from "./server.ts";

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
const parseScores = Schema.decodeUnknownSync(Schema.fromJsonString(Scores));

async function questionsFile(form: SavedForm): Promise<string> {
  const address = questionsOf(form);
  if (readCopy(copies, address) === undefined) {
    if (!save) throw new Error(`No copy of ${form.name}. Run score.ts with --save first.`);
    await makeCopy(copies, address, new URL(address).origin);
  }
  return copyPlace(copies, address);
}

/** Fills `form` in an Electron of its own, and gives each field's score. */
async function scoreOf(form: SavedForm, server: SavedServer) {
  const electron: unknown = createRequire(import.meta.url)("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const folder = join(root, "saved-runs", form.name);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const result = join(folder, "score.json");
  const child = spawn(electron, [join(import.meta.dirname, "score-host.ts")], {
    stdio: "inherit",
    env: {
      ...process.env,
      APPLYCALM_FORM: form.address,
      APPLYCALM_QUESTIONS: await questionsFile(form),
      APPLYCALM_RESULT: result,
      APPLYCALM_SAVED_PORT: String(server.port),
    },
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  if (code !== 0) throw new Error(`score-host.ts failed on ${form.name}`);
  return parseScores(readFileSync(result, "utf8"));
}

const from = (host: string) => (COPIED_HOSTS.includes(host) ? `https://${host}` : undefined);
const server = await startSavedServer({ folder: copies, ...(save ? { from } : {}) });
let [filled, required] = [0, 0];
for (const form of GREENHOUSE_FORMS) {
  if (names.length > 0 && !names.includes(form.name)) continue;
  const scores = await scoreOf(form, server);
  const right = scores.filter((one) => one.filled).length;
  [filled, required] = [filled + right, required + scores.length];
  console.log(`${form.name}: ${right} of ${scores.length}`);
  for (const one of scores.filter((each) => !each.filled)) console.log("  not filled", one);
}
await server.close();
const sent = server.sent.filter(({ address }) => new URL(address).host !== VISIT_HOST);
console.log(`Filled ${filled} of ${required} required fields. Sent ${sent.length} requests.`);
if (sent.length > 0) console.log(sent.map(({ method, address }) => [method, address]));
if (filled < required || sent.length > 0) process.exitCode = 1;
