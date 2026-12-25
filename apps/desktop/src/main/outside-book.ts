// The jobs the person's agents outside ApplyCalm suggest with one key (ARCHITECTURE §3.7). One card
// waits at a time, and nothing is made before the person's yes. A yes adds the job to their list
// and starts nothing.
import { listApplications } from "@applycalm/core/applications";
import { addProposed, type ProposedJob } from "@applycalm/core/other-applications";
import type { OutsideCalls, OutsideCame } from "@applycalm/harness-bridge/tools/outside";
import { Effect } from "effect";
import {
  type AnswerOutside,
  OUTSIDE_AN_HOUR,
  type OutsideAnswered,
  type OutsideJob,
} from "../shared/outside-agents.ts";
import { type KeptProposal, marksOf, type OutsideKept } from "./outside-file.ts";
import { linked, within } from "./proposed-jobs.ts";
import type { Workspace } from "./workspace.ts";

const HOUR_MS = 60 * 60_000;
/** The proposals it can tell of. The oldest is forgotten first. */
const MOST_KEPT = 200;

const ANOTHER_WAITS =
  "Another job still waits for the person's answer. Go on with your task, and propose this one once they answered.";
const REFUSED =
  "The person said no to this job, so ApplyCalm did not add it. Don't propose it again.";
const NO_ANSWER = "The card ended with no answer, so ApplyCalm added nothing. Tell the person.";
const NOT_ADDED =
  "The person said yes, but ApplyCalm could not add this job. Tell the person they can add it themselves.";
const NO_MORE = `ApplyCalm shows ${OUTSIDE_AN_HOUR} proposed jobs an hour, and this one is over that. Tell the person, and go on with your task.`;
const UNKNOWN =
  "ApplyCalm knows no proposal with this number. It may be an old one, or one made with another key.";

/** The hour's cards. They count on under a new key, which is no way around the limit. */
export class HourOfCards {
  #shown: readonly number[] = [];

  /** Whether one more card may show at `now`, which then counts. */
  take(now: number): boolean {
    this.#shown = this.#shown.filter((at) => now - at < HOUR_MS);
    if (this.#shown.length >= OUTSIDE_AN_HOUR) return false;
    this.#shown = [...this.#shown, now];
    return true;
  }
}

export interface BookOptions {
  readonly workspace: Workspace;
  readonly hour: HourOfCards;
  readonly now: () => number;
  /** How long one call waits for the person. */
  readonly holdMs: number;
  /** The number of the next card, which no other card has while the app runs. */
  readonly nextCard: () => number;
  readonly save: (kept: OutsideKept) => Promise<void>;
  /** Hears that a card came or went. */
  readonly turned: () => void;
  /** Hears that the person's yes added `application`. */
  readonly added: (application: number) => void;
  readonly failed: (error: unknown) => void;
}

interface Open {
  readonly job: OutsideJob;
  readonly kept: KeptProposal;
  readonly came: Promise<OutsideCame>;
  readonly settle: (came: OutsideCame) => void;
  /** The person pressed, and what they chose is being kept. */
  answered: boolean;
}

/** Whether two proposals are the same job, as in one turn (proposed-jobs.ts): two links are two. */
const same = (one: Pick<KeptProposal, "names" | "link">, other: typeof one): boolean =>
  one.names === other.names &&
  (one.link === other.link || one.link === undefined || other.link === undefined);

const waits = ({ proposal }: KeptProposal) => ({ proposal, state: "waitsForYes" }) as const;

export class OutsideBook implements Pick<OutsideCalls, "propose" | "stateOf"> {
  readonly #options: BookOptions;
  #kept: OutsideKept;
  #open: Open | undefined;
  #closed = false;

  constructor(kept: OutsideKept, options: BookOptions) {
    this.#kept = kept;
    this.#options = options;
  }

  get key(): OutsideKept["key"] {
    return this.#kept.key;
  }

  /** The job that waits for the person's answer now. */
  get job(): OutsideJob | undefined {
    return this.#open?.answered === false ? this.#open.job : undefined;
  }

  readonly propose: OutsideCalls["propose"] = async (asked, signal) => {
    const job = linked(asked);
    if (typeof job === "string") return { no: job };
    if (this.#closed) return { no: NO_ANSWER };
    const marks = marksOf(this.key, job);
    const { holdMs, hour, now } = this.#options;
    // Nothing is waited for up to the card, so no other call's comes between.
    const before = this.#find(marks);
    if (this.#open !== undefined) {
      if (!same(this.#open.kept, marks)) return { no: ANOTHER_WAITS };
    } else if (before?.refused === true) return { no: REFUSED };
    else if (before?.added !== undefined) return this.stateOf(before.proposal);
    else if (!hour.take(now())) return { no: NO_MORE };
    const open = this.#open ?? this.#show(job, before ?? { proposal: this.#kept.next, ...marks });
    return within(open.came, waits(open.kept), { holdMs, signal });
  };

  readonly stateOf: OutsideCalls["stateOf"] = async (proposal) => {
    const kept = this.#kept.proposals.find((one) => one.proposal === proposal);
    if (kept === undefined) return { no: UNKNOWN };
    if (this.#open?.kept.proposal === proposal) return waits(kept);
    const { added } = kept;
    if (added === undefined) return { proposal, state: "notAdded" };
    const found = (await this.#options.workspace(listApplications)).find(
      ({ id, createdAt }) => id === added.application && createdAt === added.createdAt,
    );
    return { proposal, state: found?.status ?? "deleted" };
  };

  /** The person's answer to `card`. One to any other card does nothing. */
  async answer({ card, allowed }: AnswerOutside): Promise<OutsideAnswered> {
    const open = this.#open;
    if (open === undefined || open.job.card !== card || open.answered) return { ended: "gone" };
    open.answered = true;
    this.#options.turned();
    if (allowed) return this.#add(open);
    this.#end(open, { no: REFUSED }, { refused: true });
    return { ended: "refused" };
  }

  /**
   * Takes the card back at once and lets nothing more in, as the key or the switch is gone. It ends
   * once an answer the person gave before is kept.
   */
  async close(): Promise<void> {
    this.#closed = true;
    const open = this.#open;
    if (open === undefined) return;
    if (!open.answered) this.#end(open, { no: NO_ANSWER }, {});
    await open.came;
  }

  /** An added job stays added, whatever the person said since to another link of it. */
  #find(marks: ReturnType<typeof marksOf>): KeptProposal | undefined {
    const known = this.#kept.proposals.filter((one) => same(one, marks));
    return known.find(({ added }) => added !== undefined) ?? known.at(-1);
  }

  #show({ company, role, link }: ProposedJob, kept: KeptProposal): Open {
    const { promise, resolve } = Promise.withResolvers<OutsideCame>();
    const shown = { card: this.#options.nextCard(), company, role };
    const job = link === undefined ? shown : { ...shown, link };
    const open: Open = { job, kept, came: promise, settle: resolve, answered: false };
    this.#open = open;
    // Kept before its answer, so the number never names another job after a restart.
    this.#keep(kept);
    this.#options.turned();
    return open;
  }

  async #add(open: Open): Promise<OutsideAnswered> {
    const { workspace, added, failed } = this.#options;
    const { proposal } = open.kept;
    try {
      const made = await workspace(
        Effect.gen(function* () {
          const id = yield* addProposed(open.job, "outside");
          const found = (yield* listApplications).find((application) => application.id === id);
          return { application: id, createdAt: found?.createdAt ?? "" };
        }),
      );
      this.#end(open, { proposal, state: "needs_you" }, { added: made });
      added(made.application);
      return { added: String(made.application) };
    } catch (error) {
      this.#end(open, { no: NOT_ADDED }, {});
      failed(error);
      return { ended: "failed" };
    }
  }

  #end(open: Open, came: OutsideCame, how: Pick<KeptProposal, "refused" | "added">): void {
    this.#open = undefined;
    this.#keep({ ...open.kept, ...how });
    open.settle(came);
    this.#options.turned();
  }

  /** Keeps `one` in place of the proposal of its number, or as the newest. */
  #keep(one: KeptProposal): void {
    const { next, proposals, key } = this.#kept;
    const isNew = one.proposal === next;
    const kept = isNew
      ? [...proposals, one].slice(-MOST_KEPT)
      : proposals.map((other) => (other.proposal === one.proposal ? one : other));
    this.#kept = { key, next: isNew ? next + 1 : next, proposals: kept };
    // The answer stands for as long as the app runs, also when it could not be written.
    this.#options.save(this.#kept).catch(this.#options.failed);
  }
}
