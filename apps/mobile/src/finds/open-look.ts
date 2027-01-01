// One search for jobs as the person sees it on the phone (ARCHITECTURE §8). It is read again each time
// the computer says that a search changed. A press goes once, and one whose answer was lost waits for
// the search to be read, so no job starts twice.
import { ChosenStarted, LookAsked, PhoneLook } from "@applycalm/core/phone-link/find-jobs";
import type { CallName } from "@applycalm/core/phone-link/messages";
import { Option, Schema } from "effect";
import type { CallEnd } from "@applycalm/core/phone-side/calls";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { stillTicked, type Ticked, ticked } from "./ticks.ts";
import { isAtWork, type LookPress, type LookTold, toldAfter } from "./told.ts";

export interface LookShown {
  /** Undefined until the computer gave it, since the app started. */
  readonly look: PhoneLook | undefined;
  /** It is from a connection that is over, so nothing on it can be pressed. */
  readonly old: boolean;
  /** Why the last read brought nothing. */
  readonly trouble: "failed" | "updateComputer" | "gone" | undefined;
  /** The press under way. Every other one waits for it. */
  readonly sending: LookPress["kind"] | undefined;
  readonly told: LookTold | undefined;
  readonly ticks: readonly Ticked[];
  /** How many ticks went as their job was left out, since the person ticked last. */
  readonly tickGone: number;
}

const NOTHING: LookShown = {
  look: undefined,
  old: true,
  trouble: undefined,
  sending: undefined,
  told: undefined,
  ticks: [],
  tickGone: 0,
};

const read = Schema.decodeUnknownOption(PhoneLook);
const asked = Schema.decodeUnknownOption(LookAsked);
const started = Schema.decodeUnknownOption(ChosenStarted);

/** Whether the person can press something of the search now. */
export const canPress = ({ look, old, sending, told }: LookShown): boolean =>
  look !== undefined && !old && sending === undefined && told?.kind !== "lost";

/** A press whose answer was lost, with the search as it was then. */
interface Lost {
  readonly press: LookPress;
  readonly before: PhoneLook;
}

export class OpenLook {
  readonly #search: string;
  readonly #link: PhoneLink;
  readonly #listeners = new Set<() => void>();
  #shown = NOTHING;
  #reading = false;
  #stale = true;
  /** Whether the list itself is before the person, and not the one yes over it. */
  #inView = false;
  /** When the look ended whose list the computer knows the person had in view. */
  #seen: string | undefined;
  #telling = false;
  #lost: Lost | undefined;

  constructor(search: string, link: PhoneLink) {
    this.#search = search;
    this.#link = link;
  }

  readonly shown = (): LookShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    if (this.#listeners.size === 1) this.look();
    return () => {
      this.#listeners.delete(changed);
      // It is read anew as the person comes back. Their ticks stay.
      if (this.#listeners.size === 0) this.#show({ old: true });
    };
  };

  /** The connection opened or ended. */
  readonly follow = (): void => {
    if (this.#link.isOpen()) {
      if (this.#shown.old) this.look();
    } else if (!this.#shown.old) this.#show({ old: true });
  };

  /** A search changed, or the person asks for this one again. */
  readonly look = (): void => {
    this.#stale = true;
    if (!this.#reading) void this.#read();
  };

  /** The person asks for a search again that did not come. */
  readonly again = (): void => {
    this.#show({ trouble: undefined });
    this.look();
  };

  /** The person sees the list, or something else over it. */
  readonly inView = (now: boolean): void => {
    const returns = now && !this.#inView && this.#shown.look !== undefined && !this.#reading;
    this.#inView = now;
    void this.#sees();
    // They may have changed something elsewhere that tells of no search, as in My profile.
    if (returns) this.look();
  };

  /** The person has read what was said about their last press. */
  readonly heard = (): void => {
    if (this.#shown.told?.kind !== "lost") this.#show({ told: undefined, tickGone: 0 });
  };

  readonly tick = (id: string): void => {
    const { look, ticks } = this.#shown;
    const job = look?.jobs.find((one) => one.id === id);
    if (job === undefined) return;
    this.heard();
    this.#show({ ticks: ticked(ticks, job), tickGone: 0 });
  };

  /** Sends `press` once, unless another one is under way or its answer is not known yet. */
  readonly press = async (press: LookPress): Promise<void> => {
    const { look } = this.#shown;
    if (look === undefined || !canPress(this.#shown) || !this.#link.isOpen()) return;
    this.#show({ sending: press.kind, told: undefined });
    const end = await this.#link.ask(...this.#callOf(press));
    if (end.state === "unknown") {
      this.#lost = { press, before: look };
      this.#show({ sending: undefined, told: { kind: "lost" } });
    } else {
      const told = this.#toldBy(press, end);
      this.#show({ sending: undefined, told });
    }
    this.look();
  };

  #callOf(press: LookPress): readonly [CallName, Schema.Json] {
    const search = this.#search;
    if (press.kind === "again") return ["lookAgain", search];
    if (press.kind === "stop") return ["stopLook", search];
    if (press.kind === "no") return ["sayNo", { search, job: press.job, no: press.no }];
    const { jobs, to, ...how } = press.yes;
    return [
      "startChosen",
      { search, jobs: jobs.map((one) => ({ ...one })), ...how, to: { ...to } },
    ];
  }

  /** What the computer's answer to `press` says. */
  #toldBy(press: LookPress, end: CallEnd): LookTold | undefined {
    if (end.state !== "done") return { kind: "notTaken" };
    if (press.kind === "stop") return undefined;
    if (press.kind === "no") {
      const { job, title, no } = press;
      return no ? { kind: "saidNo", job, title } : undefined;
    }
    if (press.kind === "start") {
      const came = Option.getOrUndefined(started(end.value));
      if (came === undefined) this.#link.outdated();
      return came;
    }
    const came = Option.getOrUndefined(asked(end.value));
    if (came === undefined) this.#link.outdated();
    // Its own look at work shows by itself.
    return came?.kind === "busy" && came.search !== this.#search ? came : undefined;
  }

  async #read(): Promise<void> {
    this.#reading = true;
    while (this.#stale && this.#listeners.size > 0 && this.#link.isOpen()) {
      this.#stale = false;
      // A read from before the press never tells of it.
      const lost = this.#lost;
      const end = await this.#link.ask("getLook", this.#search);
      // The connection ended, and the next one reads it anew.
      if (!this.#link.isOpen()) {
        this.#stale = true;
        break;
      }
      this.#came(end, lost);
    }
    this.#reading = false;
  }

  #came(end: CallEnd, lost: Lost | undefined): void {
    if (end.state !== "done") {
      this.#show({ trouble: end.state === "updateComputer" ? "updateComputer" : "failed" });
      return;
    }
    const came = read(end.value);
    if (Option.isNone(came)) {
      this.#link.outdated();
      return;
    }
    const look = came.value;
    if (look === null) {
      this.#lost = undefined;
      this.#show({ look: undefined, trouble: "gone", told: undefined, ticks: [], tickGone: 0 });
      return;
    }
    if (lost !== undefined) this.#lost = undefined;
    const { ticks, leftOut } = stillTicked(this.#shown.ticks, look.jobs);
    this.#show({
      look,
      old: false,
      trouble: undefined,
      ticks,
      tickGone: this.#shown.tickGone + leftOut,
      ...(lost === undefined ? {} : { told: toldAfter(lost.press, lost.before, look) }),
    });
    void this.#sees();
  }

  /** Tells the computer once that the person has these jobs in view, so none counts as new. */
  async #sees(): Promise<void> {
    const { look, old } = this.#shown;
    if (!this.#inView || look === undefined || old || isAtWork(look) || look.jobs.length === 0)
      return;
    const { endedAt: ended } = look;
    if (ended === null || ended === this.#seen || this.#telling) return;
    this.#telling = true;
    const end = await this.#link.ask("seeLook", { search: this.#search, ended });
    this.#telling = false;
    // One that is lost goes again with the next read.
    if (end.state !== "done") return;
    this.#seen = ended;
    // Another look may have ended meanwhile.
    void this.#sees();
  }

  #show(change: Partial<LookShown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }
}
