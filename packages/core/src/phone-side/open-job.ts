// One application as the person sees it on the phone. It is read again each time the computer says
// that it changed. A press is sent once, and what became of it is read from the application.
import { PhoneJob } from "../phone-link/job.ts";
import type { CallName } from "../phone-link/messages.ts";
import { Option, Schema } from "effect";
import type { CallEnd } from "./calls.ts";
import { NEW_REVIEW, type Review, sameProposal, switchesPress, taken } from "./cv-review.ts";
import { type Picked, sameFit } from "./fit-choice.ts";
import { arrived, isRead, keepsOthers, type Press, stillWaits } from "./press.ts";
import { quiet } from "./waits.ts";

/** How the application asks the computer. */
export type Ask = (name: CallName, input: Schema.Json) => Promise<CallEnd>;

/** The computer, as the application asks it. */
interface Computer {
  readonly ask: Ask;
  /** Says that the computer wrote what this app cannot read. */
  readonly outdated: () => void;
}

/**
 * What the person has to know about their last press:
 * - `lost`: the connection ended before the computer said whether it took the press.
 * - `notArrived`: it asks the same again, so it has not taken the press.
 * - `answered`: it asks that no more, so it took this answer or one given to it.
 * - `changed`: something else waits by now, or the computer was answered first.
 * - `cvChanged`: the CV is no longer the one they read.
 * - `cvAtWork`: the agent works on their comments on the CV.
 * - `notTaken`: the computer refused, and still asks the same.
 * - `skipped`: it took Skip, after which nothing of the application waits here.
 */
export type Told =
  | "lost"
  | "notArrived"
  | "answered"
  | "changed"
  | "cvChanged"
  | "cvAtWork"
  | "notTaken"
  | "skipped";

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
  /** What the person picked on the fit card and set on the CV's changes, and has not sent. Both are
   * held in memory alone, and go once the computer asks something else. */
  readonly picked: Picked;
  readonly review: Review;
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
  picked: {},
  review: NEW_REVIEW,
};

/** Why the computer did not take a press on the CV, which it says in its answer. */
function cvTold(value: unknown, press: Press, job: PhoneJob): Told | undefined {
  if (value === "agentAtWork") return "cvAtWork";
  if (value === "notWaiting") return "changed";
  // Once no CV waits, there is none to review again.
  const changed = job.cvChanges === null ? "changed" : "cvChanged";
  if (value === "changed") return changed;
  // Comments get false for both reasons. The CV they read is still there while the agent works.
  if (value === false && press.name === "askCvChanges")
    return isRead(job, press.input.revision) ? "cvAtWork" : changed;
  return undefined;
}

/** Whether the computer took comments whose answer was lost. */
const cameAnyway = ({ press, end }: Pressed, job: PhoneJob): boolean =>
  end.state === "unknown" && press.name === "askCvChanges" && arrived(press.input, job);

/** Whether the computer said yes to a press, and not why it did not take it. */
const tookIt = ({ end }: Pressed): boolean =>
  end.state === "done" && end.value !== false && typeof end.value !== "string";

/** Whether the switches the computer holds are as this phone had them last. It holds those of a
 * press it took. After a lost answer they can be as sent, or as before. */
function asLeft(pressed: Pressed | undefined, before: PhoneJob | undefined, job: PhoneJob) {
  const same = !keepsOthers(job, before?.cvChanges?.off ?? []);
  if (pressed === undefined) return same;
  const { press, end } = pressed;
  if (press.name !== "askCvChanges" && press.name !== "keepCvSwitches") return same;
  const asSent = !keepsOthers(job, press.input.dropped);
  if (end.state === "unknown") return asSent || same;
  return tookIt(pressed) ? asSent : same;
}

function toldOf(pressed: Pressed, job: PhoneJob): Told | undefined {
  const { press, end } = pressed;
  const waits = stillWaits(press, job) && !cameAnyway(pressed, job);
  const refused = waits ? "notTaken" : "changed";
  if (end.state === "done") {
    if (press.name === "skipJob") return "skipped";
    if (press.name === "startWaiting" || press.name === "moveApplication")
      return end.value === false ? refused : undefined;
    return cvTold(end.value, press, job);
  }
  // The switches show where they stand.
  if (press.name === "keepCvSwitches" && !waits) return undefined;
  if (end.state === "refused") return refused;
  return waits ? "notArrived" : "answered";
}

export class OpenJob {
  readonly #application: string;
  readonly #computer: Computer;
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
  /** The press the person was told to send again, until the computer has it. */
  #toldOf: Pressed | undefined;

  constructor(application: string, computer: Computer, connected: boolean) {
    this.#application = application;
    this.#computer = computer;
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
    // The computer tells of no CV the person adds there, so a job without one is read again too.
    const noCv = this.#shown.job?.fit?.cvs.length === 0;
    // A read that ended without an answer is made again here, and not at once.
    if (open && (!before || this.#again || noCv)) this.#look();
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

  pick(picked: Picked): void {
    this.#show({ picked: { ...this.#shown.picked, ...picked } });
  }

  /** Changes what the person set on the CV's changes. */
  set(review: Review): void {
    this.#show({ review });
  }

  /** As `set`, for a switch or the file. The computer hears of it when it holds comments. */
  readonly move = (review: Review): void => {
    const { job, sending, old } = this.#shown;
    const changes = job?.cvChanges;
    if (!changes || old || sending !== undefined) return;
    this.#show({ review });
    if (changes.asked) void this.press(switchesPress(this.#application, changes, review));
  };

  /** Sends what the person pressed, unless another press is under way or the screen is old. It gives
   * whether the computer said that it took it. */
  readonly press = async (press: Press): Promise<boolean> => {
    const { sending, old } = this.#shown;
    if (old || sending !== undefined) return false;
    this.#show({ sending: press, told: undefined });
    const end = await this.#computer.ask(press.name, press.input);
    const pressed = { press, end };
    this.#pressed = pressed;
    if (end.state === "unknown") this.#show({ told: "lost" });
    this.#look();
    return tookIt(pressed);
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
      const end = await this.#computer.ask("getJob", this.#application);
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
    // It refuses to give an application it does not have, so it gave one this app cannot read.
    if (end.state === "done" && job === undefined) {
      this.#again = true;
      this.#computer.outdated();
      return;
    }
    if (job === undefined) {
      this.#pressed = undefined;
      this.#show({ job: undefined, old: false, missing: true, sending: undefined });
      return;
    }
    const waiting = new Set(job.questions.map(({ number }) => number));
    for (const number of this.#drafts.keys()) if (!waiting.has(number)) this.#drafts.delete(number);
    const { job: before, picked } = this.#shown;
    const late = this.#toldOf !== undefined && cameAnyway(this.#toldOf, job);
    this.#show({
      job,
      old: !this.#connected,
      missing: false,
      picked: sameFit(before?.fit, job.fit) ? picked : {},
      review: sameProposal(before?.cvChanges, job.cvChanges)
        ? this.#unsent(pressed ?? (late ? this.#toldOf : undefined), job)
        : NEW_REVIEW,
      ...this.#settled(pressed, job),
    });
  }

  #settled(pressed: Pressed | undefined, job: PhoneJob): Partial<JobShown> {
    if (pressed === undefined || pressed !== this.#pressed) return this.#outdated(job);
    this.#pressed = undefined;
    const told = toldOf(pressed, job);
    this.#toldOf = told === "notArrived" || told === "notTaken" ? pressed : undefined;
    return { sending: undefined, told };
  }

  /** What the person set on the CV's changes that the computer does not hold now. */
  #unsent(pressed: Pressed | undefined, job: PhoneJob): Review {
    const { job: before, review: shown } = this.#shown;
    // A switch moved at the computer is no part of the way back from the person's own file.
    const review = asLeft(pressed, before, job) ? shown : { ...shown, before: undefined };
    if (pressed === undefined) return review;
    const { press } = pressed;
    if (press.name === "keepCvSwitches") return { ...review, moved: NEW_REVIEW.moved };
    if (press.name !== "askCvChanges") return review;
    return tookIt(pressed) || cameAnyway(pressed, job) ? taken(review, press.input) : review;
  }

  /** Nobody is told to send again what someone else has answered since, or that they skipped what
   * they took up again at the computer. */
  #outdated(job: PhoneJob): Partial<JobShown> {
    const { told } = this.#shown;
    if (told === "skipped" && !quiet(job)) return { told: undefined };
    const again = this.#toldOf;
    if (again === undefined || (stillWaits(again.press, job) && !cameAnyway(again, job))) return {};
    this.#toldOf = undefined;
    return told === "notArrived" || told === "notTaken" ? { told: "answered" } : {};
  }
}
