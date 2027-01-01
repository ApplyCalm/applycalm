// A stand-in for what a command reaches outside the workspace: its terminal, its clock and the app
// it hands things to. Made-up data only (AGENTS.md, rule 8).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { addApplication } from "@applycalm/core/applications";
import { handOff } from "@applycalm/core/fill";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { type Outside, runCommand } from "../../../src/main/command/run.ts";
import type { Handover } from "../../../src/main/command/words.ts";
import { testFolder } from "../folder.ts";

export const folder = testFolder("command-run");
export const LINK = "https://jobs.orchard-lane.example/12";
export const soon = { timeout: 20_000 };
/** Longer than any command of these tests has to wait, by the stand-in clock. */
const TOO_LONG_MS = 120_000;

/** A data folder of its own, and what a command did beside reading it. */
export class Desk implements Outside {
  readonly data: string;
  readonly systemLanguages = ["en-GB"];
  printed = "";
  said = "";
  readonly opened: string[] = [];
  readonly handed: Handover[] = [];
  /** What the open app does with a message. Undefined while none is open. */
  app: ((message: Handover) => void) | undefined;
  /** What happens in the app at each pause of a command that waits. */
  meanwhile: (() => Promise<unknown>)[] = [];
  given = "";
  /** How much longer than asked each pause takes, by the number of pauses before it. */
  late: (pauses: number) => number = () => 0;
  /** How far the computer's clock is set on at a pause, by the number of pauses before it. */
  clock: (pauses: number) => number = () => 0;
  pauses = 0;
  /** Whether it is a terminal of Windows. */
  rereads = false;
  #time = 0;
  #from = 0;
  /** What the computer's clock says as no time has gone by. */
  #start = Date.now();

  constructor(name: string) {
    this.data = join(folder, name);
    mkdirSync(join(this.data, "workspace"), { recursive: true });
  }

  /** Runs `work` on the workspace, as the app would. */
  readonly store = <A, E>(work: Effect.Effect<A, E, SqlClient.SqlClient>): Promise<A> =>
    Effect.runPromise(work.pipe(Effect.provide(storageLayer(join(this.data, "workspace")))));

  readonly run = async (...words: readonly string[]) => {
    this.printed = "";
    this.said = "";
    return runCommand(words, this);
  };
  readonly print = async (text: string) => {
    this.printed += text;
  };
  readonly say = async (text: string) => {
    this.said += text;
  };
  readonly input = async () => ({ text: this.given });
  /** Why the app does not open, or undefined while it does. */
  broken: Error | undefined;
  readonly open = async (link: string) => {
    if (this.broken !== undefined) throw this.broken;
    this.opened.push(link);
  };
  readonly handOver = (message: Handover) => {
    this.handed.push(message);
    this.app?.(message);
    return this.app !== undefined;
  };
  readonly now = () => this.#start + this.#time;
  readonly elapsed = () => this.#time;
  readonly pause = async (ms: number) => {
    const late = this.late(this.pauses);
    this.#time += ms + late;
    this.#start += this.clock(this.pauses);
    // How late a pause ends is no wait of the command.
    this.#from += late;
    this.pauses += 1;
    if (this.#time - this.#from > TOO_LONG_MS) throw new Error("The command waits without end.");
    await this.meanwhile.shift()?.();
  };
}

export const adding = (roleTitle: string, sourceUrl = LINK) =>
  addApplication({
    company: "Orchard Lane",
    roleTitle,
    location: "Leeds",
    sourceUrl,
    status: "in_progress",
  });

/** How a turn ends that the app closed on, which it takes up by itself at its next start. */
export const cutOff = { kind: "ended", reason: "stopped", cutOff: "agent" } as const;

export const ready = (run: number) => handOff(run, { reason: "ready_to_submit", message: "" });
