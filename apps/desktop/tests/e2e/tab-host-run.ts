// Runs tab-host.ts, which holds a tab in an Electron of its own, never shown, and gives what it
// read, for the tests of the relay and the snapshot (snapshot.e2e.ts), of held forms
// (held.e2e.ts) and of the agent's pages kept to the public web (public-web.e2e.ts).
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { after } from "node:test";
import { Schema } from "effect";
import { readResult } from "./tab-result.ts";
import { readActs, type Steps } from "./tab-acts-file.ts";
import { UNSEEN } from "./unseen.ts";

const readCame = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Number));

// A host still running when the tests end, such as one that hung, is stopped with them.
const hosts = new Set<ChildProcess>();
after(() => {
  for (const host of hosts) host.kill("SIGKILL");
});

/** What the phone companion's runs look at (tab-phone.ts). */
type PhoneRun =
  | "phone-input"
  | "phone-pictures"
  | "phone-text"
  | "phone-sends"
  | "phone-press"
  | "phone-late"
  | "phone-stale"
  | "phone-stream"
  | "phone-stream-ends"
  | "phone-stream-held"
  | "phone-stream-quits"
  | "phone-stream-taps"
  | "phone-lists"
  | "phone-boxes"
  | "phone-width"
  | "phone-zoom"
  | "phone-gone"
  | "phone-seat";

/** The parts of the run in forms that send something as they are typed in (tab-typed-sends.ts). */
type TypedRun =
  | "typed-sends"
  | "typed-unmarked"
  | "typed-leaves"
  | "typed-besides"
  | "typed-loads"
  | "typed-shut";

/** The parts of the run on a modern ATS form (tab-ats.ts). */
type AtsRun = "ats" | "ats-traps" | "ats-private" | "ats-buttons";

/** The runs tab-host.ts knows. */
export type HostRun =
  | "read"
  | "held"
  | "scheme"
  | "look"
  | "look-all"
  | "public"
  | "turn"
  | "forget-read"
  | "phone-tries"
  | AtsRun
  | "slow-lists"
  | "own-form"
  | "holds"
  | "hold-gaps"
  | "acts-apart"
  | "steps"
  | "more"
  | "more-turns"
  | "send-keys"
  | "menu-keys"
  | "settles"
  | "find"
  | "point"
  | "labelled"
  | "labelled-cases"
  | "drawn-boxes"
  | "left-frames"
  | "covered"
  | "closed-parts"
  | "profiles"
  | "recorded"
  | PhoneRun
  | "file-buttons"
  | "file-buttons-refused"
  | "file-covers"
  | "file-sends"
  | "frame-sites"
  | "handles"
  | "late-frames"
  | TypedRun
  | "acts"
  | "takes"
  | "picks"
  | "yes"
  | "yes-page"
  | "yes-frames"
  | "boxes"
  | "box-owners"
  | "box-words"
  | "box-oks"
  | "crashes";

/** Runs tab-host.ts's `run` on `address` with `more` in its environment, and gives what it wrote. */
async function runHost(
  folder: string,
  address: string,
  run: HostRun,
  more: NodeJS.ProcessEnv = {},
): Promise<unknown> {
  const electron: unknown = createRequire(import.meta.url)("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const result = join(folder, "result.json");
  // The tests run on Electron's Node. The host runs as Electron itself.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key !== "ELECTRON_RUN_AS_NODE"),
  );
  // A run of the phone places its windows itself, and needs to know which one is covered.
  const switches = run.startsWith("phone-") ? [] : UNSEEN;
  const child = spawn(electron, [...switches, join(import.meta.dirname, "tab-host.ts")], {
    stdio: "inherit",
    env: {
      ...env,
      ...more,
      APPLYCALM_USER_DATA: join(folder, "user-data"),
      APPLYCALM_TAB_URL: address,
      APPLYCALM_RESULT: result,
      APPLYCALM_TAB_RUN: run,
    },
  });
  hosts.add(child);
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  hosts.delete(child);
  assert.equal(code, 0, "tab-host.ts failed");
  return JSON.parse(readFileSync(result, "utf8"));
}

/**
 * Runs tab-host.ts's `run` with a viewer on every tab it opens, and gives what it saw and how many
 * pictures came of each tab (tab-watched.ts).
 */
export async function watchedInHost(folder: string, address: string, run: HostRun) {
  const file = join(folder, "pictures.json");
  const seen = await runHost(folder, address, run, { APPLYCALM_TAB_WATCHED: file });
  const came: unknown = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  return { seen, came: Object.values(readCame(came)) };
}

/** Runs tab-host.ts's `run` as its own test does, and gives what it saw. */
export const unwatchedInHost = runHost;

/** Runs tab-host.ts on `address`, and gives what it read. */
export const readInHost = async (folder: string, address: string) =>
  readResult(await runHost(folder, address, "read"));

/** Runs tab-host.ts's held forms on the form server's `address`, and gives what it saw. */
export const holdInHost = (folder: string, address: string) => runHost(folder, address, "held");

/** Runs tab-host.ts's tries off the public web on the form server's `address`, and gives what each got. */
export const publicInHost = (folder: string, address: string) => runHost(folder, address, "public");

/** Runs tab-host.ts's turns that a refusal off the web meets as the tab goes to the person. */
export const turnInHost = (folder: string) => runHost(folder, "http://127.0.0.1:9/", "turn");

/** Runs tab-host.ts's turns and tabs that end, and gives whether what they read was forgotten. */
export const forgetReadInHost = (folder: string) =>
  runHost(folder, "http://127.0.0.1:9/", "forget-read");

/** Runs tab-host.ts's tries of a phone beside a turn at work, and gives what came of each. */
export const phoneTriesInHost = (folder: string) =>
  runHost(folder, "http://127.0.0.1:9/", "phone-tries");

/** Runs tab-host.ts's colour scheme run on `address`, and gives what the page was told. */
export const schemeInHost = (folder: string, address: string) => runHost(folder, address, "scheme");

/** Runs tab-host.ts's look run on `address`, and gives what each page was told. */
export const lookInHost = (folder: string, address: string) => runHost(folder, address, "look");

/** Runs tab-host.ts's run of a look for every tab on `address`, and gives what each was told. */
export const lookAllInHost = (folder: string, address: string) =>
  runHost(folder, address, "look-all");

/** Runs a part of tab-host.ts's modern ATS form test (playbook clicks and ARIA comboboxes) on `address`. */
export const atsInHost = (folder: string, address: string, run: AtsRun) =>
  runHost(folder, address, run);

/** Runs tab-host.ts's choices in drawn lists that load their options, on `address`. */
export const slowListsInHost = (folder: string, address: string) =>
  runHost(folder, address, "slow-lists");

/** Runs tab-host.ts's answers on an employer's own form, which no playbook knows, on `address`. */
export const ownFormInHost = (folder: string, address: string) =>
  runHost(folder, address, "own-form");

/** Runs tab-host.ts's holds after such presses, on `address`, and gives how each ended. */
export const holdsInHost = (folder: string, address: string) => runHost(folder, address, "holds");

/** Runs tab-host.ts's tries of a page that the hold once missed, on `address`. */
export const gapsInHost = (folder: string, address: string) =>
  runHost(folder, address, "hold-gaps");

/** Runs tab-host.ts's forms the person submits beside an act of the agent's, on `address`. */
export const actsApartInHost = (folder: string, address: string) =>
  runHost(folder, address, "acts-apart");

/** Runs tab-host.ts's presses of a form's step buttons, which no playbook knows, on `address`. */
export const stepsInHost = (folder: string, address: string) => runHost(folder, address, "steps");

/** Runs tab-host.ts's presses of what shows more of the list of jobs at `address`. */
export const moreInHost = (folder: string, address: string) => runHost(folder, address, "more");

/** Runs tab-host.ts's turns on that list: how they end, move, send, open and leave its page. */
export const moreTurnsInHost = (folder: string, address: string) =>
  runHost(folder, address, "more-turns");

/** Runs tab-host.ts's forms the person sends with a key, on `address`, and gives how each ended. */
export const sendKeysInHost = (folder: string, address: string) =>
  runHost(folder, address, "send-keys");

/** Runs tab-host.ts's keys of the menu in the page at `address`, and gives what each let its form do. */
export const menuKeysInHost = (folder: string, address: string) =>
  runHost(folder, address, "menu-keys");

/** Runs tab-host.ts's reads of a page that takes no press for a moment, on `address`. */
export const settlesInHost = (folder: string, address: string) =>
  runHost(folder, address, "settles");

/** Runs tab-host.ts's steps that repeat on the page at `address`, and gives what each left held. */
export const handlesInHost = (folder: string, address: string) =>
  runHost(folder, address, "handles");

/** Runs tab-host.ts's searches of the page at `address` while the agent has the tab. */
export const findInHost = (folder: string, address: string) => runHost(folder, address, "find");

/** Runs tab-host.ts's pointing at the fields of the page at `address`, by mouse and by keys. */
export const pointInHost = (folder: string, address: string) => runHost(folder, address, "point");

/** Runs tab-host.ts's presses of a person who points at a form while the agent types in it. */
export const pointBusyInHost = (folder: string, address: string) =>
  runHost(folder, `${address}#busy`, "point");

/** Runs tab-host.ts's pointing in one application's form while the agent works in another's. */
export const pointApartInHost = (folder: string, address: string) =>
  runHost(folder, `${address}#apart`, "point");

/** Runs tab-host.ts's look at what the fields of the page at `address` are named by. */
export const pointNamesInHost = (folder: string, address: string) =>
  runHost(folder, `${address}#names`, "point");

/** Runs tab-host.ts's pointings that are stopped, cut off or left behind by their page. */
export const pointEndsInHost = (folder: string, address: string) =>
  runHost(folder, `${address}#ends`, "point");

/** Runs tab-host.ts's answers on a form that hides its choices and file fields, on `address`. */
export const labelledInHost = (folder: string, address: string) =>
  runHost(folder, address, "labelled");

/** Runs tab-host.ts's reads of the small pages of labelled-cases.html, on `address`. */
export const labelledCasesInHost = (folder: string, address: string) =>
  runHost(folder, address, "labelled-cases");

/** Runs tab-host.ts's ticks of the boxes a page draws beside their words, on `address`. */
export const drawnBoxesInHost = (folder: string, address: string) =>
  runHost(folder, address, "drawn-boxes");

/** Runs tab-host.ts's ticks of the boxes a page draws something over, on `address`. */
export const coveredInHost = (folder: string, address: string) =>
  runHost(folder, address, "covered");

/** Runs tab-host.ts's presses on the closed parts of the form at `address`. */
export const closedPartsInHost = (folder: string, address: string) =>
  runHost(folder, address, "closed-parts");

/** Runs tab-host.ts's tabs of two browser profiles on `address`, and gives what each was given. */
export const profilesInHost = (folder: string, address: string) =>
  runHost(folder, address, "profiles");

/** Runs tab-host.ts's recorded turns on `address`, and gives what each recording kept. */
export const recordedInHost = (folder: string, address: string) =>
  runHost(folder, address, "recorded");

/**
 * Runs tab-host.ts's phone companion on `address`: `run` says whether what a page hears of its
 * input, how many pictures come, how they share the debugger with the agent, which boxes take its
 * text, which input lets a form leave, which input the engine refuses, what its lists hold, who
 * answers its messages, how wide it is, where its places are at a zoom, or what is left of one that went.
 */
export const phoneInHost = (folder: string, address: string, run: PhoneRun) =>
  runHost(folder, address, run);

/** Runs tab-host.ts's uploads to the file fields a page draws a look for, on `address`. */
export const fileCoversInHost = (folder: string, address: string) =>
  runHost(folder, address, "file-covers");
export const fileButtonsInHost = (
  folder: string,
  address: string,
  run: "file-buttons" | "file-buttons-refused",
) => runHost(folder, address, run);
export const fileSendsInHost = (folder: string, address: string) =>
  runHost(folder, address, "file-sends");

/** Runs a part of tab-host.ts's answers in forms that send something as they are typed in, on `address`. */
export const typedSendsInHost = (folder: string, address: string, run: TypedRun) =>
  runHost(folder, address, run);

/** Runs tab-host.ts's answers in fields inside frames of the form's page, on `address`. */
export const frameSitesInHost = (folder: string, address: string) =>
  runHost(folder, address, "frame-sites");

/** Runs tab-host.ts on what the app keeps of a frame that left its page, on `address`. */
export const leftFramesInHost = (folder: string, address: string) =>
  runHost(folder, address, "left-frames");

/** Runs tab-host.ts's first reads of a frame in a frame that is told of late, on `address`. */
export const lateFramesInHost = (folder: string, address: string) =>
  runHost(folder, address, "late-frames");

/** A step of them that chooses `option` in the list `name`. */
export const select = (name: string, option: string) => ({
  kind: "select" as const,
  role: "combobox",
  name,
  option,
});

/** Runs tab-host.ts's acts of `steps` on `address`, each by its element's role and name. */
export async function actsInHost(folder: string, address: string, steps: Steps) {
  const { answers, kept } = await actsReadInHost(folder, address, steps);
  return { answers, kept };
}

/** Runs the same acts, and gives what the agent's read shows after them too, as `tree`. */
export async function actsReadInHost(folder: string, address: string, steps: Steps) {
  writeFileSync(join(folder, "steps.json"), JSON.stringify(steps));
  return readActs(await runHost(folder, address, "acts"));
}

/** Runs tab-host.ts's takes of the tab while the agent acts, moves or reads, on `address`. */
export const takesInHost = (folder: string, address: string) => runHost(folder, address, "takes");

/** Runs tab-host.ts's picks in each kind of list, on a form no playbook knows, on `address`. */
export const picksInHost = (folder: string, address: string) => runHost(folder, address, "picks");

/**
 * Runs tab-host.ts's boxes a page puts on the screen, as confirm() does, on `address`: `run` says
 * whether as they come, whose they are while a turn works, what the agent hears of them, or which
 * answer counts as the person's press.
 */
export const boxesInHost = (
  folder: string,
  address: string,
  run: "boxes" | "box-owners" | "box-words" | "box-oks" = "boxes",
) => runHost(folder, address, run);

/** Runs tab-host.ts's acts that stop for the person's yes, on `address`. */
export const yesInHost = (folder: string, address: string) => runHost(folder, address, "yes");

/** Runs tab-host.ts's acts on a page that changes while the person is asked, on `address`. */
export const yesPageInHost = (folder: string, address: string) =>
  runHost(folder, address, "yes-page");

/** Runs tab-host.ts's acts asked about while frames of their page load, on `address`. */
export const yesFramesInHost = (folder: string, address: string) =>
  runHost(folder, address, "yes-frames");

/** Runs tab-host.ts's crashes just before a tab's first page shows, and gives what the tab said. */
export const crashesInHost = (folder: string) => runHost(folder, "http://127.0.0.1:9/", "crashes");
