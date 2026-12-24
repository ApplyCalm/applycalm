// One application as the person sees it on the phone. It is read again each time the computer says
// that it changed. A press is sent once, and what became of it is read from the application.
import { PhoneJob } from "@applycalm/core/phone-link/job";
import type { CallName } from "@applycalm/core/phone-link/messages";
import { Option, Schema } from "effect";
import type { CallEnd } from "../link/calls.ts";
import { type Press, stillWaits } from "./press.ts";

/** How the application asks the computer. */
export type Ask = (name: CallName, input: Schema.Json) => Promise<CallEnd>;

/**
 * What the person has to know about their last press:
 * - `lost`: the connection ended before the computer said whether it took the press.
 * - `notArrived`: it asks the same again, so it has not taken the press.
 * - `answered`: it asks that no more, so it took this answer or one given to it.
 * - `changed`: something else waits by now, or the computer was answered first.
 * - `cvChanged`: the CV is no longer the one they read.
 * - `cvAtWork`: the agent works on their comments on the CV.
 * - `notTaken`: the computer refused, and still asks the same.
 */
export type Told =
  | "lost"
  | "notArrived"
  | "answered"
  | "changed"
  | "cvChanged"
  | "cvAtWork"
  | "notTaken";

export interface JobShown {
  /** Undefined until the computer gave it, since the app started. */
  readonly job: PhoneJob | undefined;
  /** Whether it is from a connection that is over, so nothing on it can be pressed. */
  readonly old: boolean;
  /** The computer did not give it when it was last asked. */
  readonly missing: boolean;
  /** The press under way. Every other one waits for it. */
  readonly sending: Press | undefined;
  readonly told: Told | undefined;
}

export interface Draft {
  readonly text: string;
  readonly save: boolean;
}

interface Pressed {
  readonly press: Press;
  readonly end: CallEnd;
}

const decode = Schema.decodeUnknownOption(PhoneJob);
const NOTHING: JobShown = {
  job: undefined,
  old: true,
  missing: false,
  sending: undefined,
  told: undefined,
};

/** Why the computer did not take a press on the CV, which it says in its answer. */
function cvTold(value: unknown, waits: boolean): Told | undefined {
  if (value === "agentAtWork") return "cvAtWork";
  if (value === "notWaiting") return "changed";
  if (value === "changed") return "cvChanged";
  // Comments get false for both reasons. The CV they read is still there while the agent works.
  if (value === false) return waits ? "cvAtWork" : "cvChanged";
  return undefined;
}

function toldOf({ press, end }: Pressed, job: PhoneJob): Told | undefined {
  const waits = stillWaits(press, job);
  if (end.state === "done") return cvTold(end.value, waits);
  if (end.state === "refused") return waits ? "notTaken" : "changed";
  return waits ? "notArrived" : "answered";
}

export class OpenJob {
  readonly #application: string;
  readonly #ask: Ask;
  readonly #listeners = new Set<() => void>();
  /** What the person wrote and has not sent, by question. It is held in memory alone. */
  readonly #drafts = new Map<number, Draft>();
  #shown = NOTHING;
  #connected = false;
  /** A read under way, and whether another one has to follow it. */
  #reading = false;
  #again = false;
  /** A press whose outcome the next read tells. */
  #pressed: Pressed | undefined;
  /** The press the person was told of last. */
  #toldOf: Press | undefined;

  constructor(application: string, ask: Ask, connected: boolean) {
    this.#application = application;
    this.#ask = ask;
    this.#connected = connected;
  }

  readonly shown = (): JobShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    if (this.#listeners.size === 1) this.#look();
    return () => {
      this.#listeners.delete(changed);
      // What was said about a press is read by now. What the person wrote stays.
      if (this.#listeners.size === 0) this.#show({ old: true, told: undefined });
    };
  };

  /** Whether the connection is open now. The computer is heard of again every ten seconds. */
  connection(open: boolean): void {
    const before = this.#connected;
    this.#connected = open;
    if (!open && before) this.#lost();
    // A read that ended without an answer is made again here, and not at once.
    if (open && (!before || this.#again)) this.#look();
  }

  /** The computer said that the application changed, or the person asks to read it again. */
  readonly look = (): void => this.#look();

  /** The person has read what was said about their last press. */
  readonly heard = (): void => this.#show({ told: undefined });

  draft(number: number): Draft | undefined {
    return this.#drafts.get(number);
  }

  write(number: number, draft: Draft): void {
    this.#drafts.set(number, draft);
  }

  /** Sends what the person pressed, unless another press is under way or the screen is old. */
  readonly press = async (press: Press): Promise<void> => {
    const { sending, old } = this.#shown;
    if (old || sending !== undefined) return;
    this.#show({ sending: press, told: undefined });
    const end = await this.#ask(press.name, press.input);
    this.#pressed = { press, end };
    if (end.state === "unknown") this.#show({ told: "lost" });
    this.#look();
  };

  /** What was said of an earlier press goes too: the screen says one thing at a time. */
  #lost(): void {
    this.#show({ old: true, told: this.#shown.told === "lost" ? "lost" : undefined });
  }

  #show(change: Partial<JobShown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }

  #look(): void {
    this.#again = true;
    if (!this.#reading) void this.#read();
  }

  async #read(): Promise<void> {
    this.#reading = true;
    while (this.#again && this.#connected && this.#wanted()) {
      this.#again = false;
      const pressed = this.#pressed;
      const end = await this.#ask("getJob", this.#application);
      if (end.state === "unknown") {
        this.#again = true;
        break;
      }
      this.#took(end, pressed);
    }
    this.#reading = false;
  }

  /** Whether anyone sees the application, or a press still waits to be told of. */
  #wanted(): boolean {
    return this.#listeners.size > 0 || this.#pressed !== undefined;
  }

  /** What a read brought. It tells of `pressed`, whose call was over before the read began. */
  #took(end: CallEnd, pressed: Pressed | undefined): void {
    const job = end.state === "done" ? Option.getOrUndefined(decode(end.value)) : undefined;
    if (job === undefined) {
      this.#pressed = undefined;
      this.#show({ job: undefined, old: false, missing: true, sending: undefined });
      return;
    }
    const waiting = new Set(job.questions.map(({ number }) => number));
    for (const number of this.#drafts.keys()) if (!waiting.has(number)) this.#drafts.delete(number);
    this.#show({ job, old: !this.#connected, missing: false, ...this.#settled(pressed, job) });
  }

  #settled(pressed: Pressed | undefined, job: PhoneJob): Partial<JobShown> {
    if (pressed === undefined || pressed !== this.#pressed) return this.#outdated(job);
    this.#pressed = undefined;
    this.#toldOf = pressed.press;
    return { sending: undefined, told: toldOf(pressed, job) };
  }

  /** Nobody is told to send again what someone else has answered since. */
  #outdated(job: PhoneJob): Partial<JobShown> {
    const { told } = this.#shown;
    if (this.#toldOf === undefined || (told !== "notArrived" && told !== "notTaken")) return {};
    return stillWaits(this.#toldOf, job) ? {} : { told: "answered" };
  }
}
