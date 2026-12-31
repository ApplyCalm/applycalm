// What this computer tells ApplyCalm's own server for a person who turned that on: each day of use
// once it is over, as numbers with no name in them (packages/server-contract/src/counts.ts). While
// it is off, nothing is kept and nothing goes out.
import type { useBetween } from "@applycalm/core/day-of-use";
import { type DayOfUse, Tool } from "@applycalm/server-contract/counts";
import { type Effect, Schema } from "effect";
import type { Language } from "../shared/languages.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { SendDay } from "./server-counts.ts";
import { daysIn, forgetDays, keepDays, type KeptDays } from "./use-counts-file.ts";

export { USE_COUNTS_FILE } from "./use-counts-file.ts";

/** A day the server did not take within this many days is dropped. */
const DAYS_KEPT = 7;

const isTool = Schema.is(Tool);

type Use = Effect.Success<ReturnType<typeof useBetween>>;

interface UseCountsOptions {
  /** The app's own folder, outside the workspace. */
  readonly data: string;
  /** What the workspace holds of the time from one moment until another. */
  readonly use: (from: string, to: string) => Promise<Use>;
  readonly send: SendDay;
  readonly language: () => Language;
  readonly system: NodeJS.Platform;
  readonly now: () => Date;
}

const two = (n: number) => String(n).padStart(2, "0");
/** The day of `at` by this computer's clock. */
const dayOf = (at: Date): string =>
  `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
/** The moment `day` begins here, or the one `later` days after it does. */
function startOf(day: string, later = 0): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date + later);
}
const mondayOf = (day: string) => dayOf(startOf(day, -((startOf(day).getDay() + 6) % 7)));

/** What `day` is the first of, where `before` is the last day of use before it. */
const firstOf = (day: string, before: string | undefined): (typeof DayOfUse.Type)["first"] => ({
  ever: before === undefined,
  month: before?.slice(0, 7) !== day.slice(0, 7),
  week: before === undefined || mondayOf(before) !== mondayOf(day),
});

const systemOf = (platform: NodeJS.Platform): (typeof DayOfUse.Type)["system"] => {
  if (platform === "darwin") return "mac";
  return platform === "win32" ? "windows" : "linux";
};

export class UseCounts {
  readonly #options: UseCountsOptions;
  readonly #steps = oneAtATime();
  #on = false;

  constructor(options: UseCountsOptions) {
    this.#options = options;
  }

  /** The person turned it on or off. Off deletes what waits at once. */
  turned(on: boolean): Promise<void> {
    this.#on = on;
    return this.#steps.inTurn(async () => {
      if (on) await this.#noteToday();
      else await forgetDays(this.#options.data);
    });
  }

  /** Notes today as a day of use, and sends each day before it that waits. */
  look(): Promise<void> {
    return this.#steps.inTurn(async () => {
      if (!this.#on) return;
      let kept = await this.#noteToday();
      for (const day of kept.waiting.slice(0, -1)) {
        const message = await this.#message(day, kept.sent, kept.since);
        // The person can turn it off between two days.
        if (!this.#on || !(await this.#options.send(message))) return;
        kept = { ...kept, waiting: kept.waiting.filter((one) => one !== day), sent: day };
        await keepDays(this.#options.data, kept);
      }
    });
  }

  /** What today comes to so far, in the words that go out for a day. Nothing is kept or sent. */
  today(): Promise<typeof DayOfUse.Type> {
    return this.#steps.inTurn(async () => {
      const day = dayOf(this.#options.now());
      const kept = await daysIn(this.#options.data);
      const before = kept?.waiting.findLast((one) => one !== day) ?? kept?.sent;
      return this.#message(day, before, kept?.since);
    });
  }

  async #noteToday(): Promise<KeptDays> {
    const { data, now } = this.#options;
    const at = now();
    const today = dayOf(at);
    const kept = (await daysIn(data)) ?? { since: at.toISOString(), waiting: [] };
    const oldest = dayOf(startOf(today, -DAYS_KEPT));
    const others = kept.waiting.filter((day) => day >= oldest && day < today);
    const noted = { ...kept, waiting: [...others, today] };
    if (JSON.stringify(noted) !== JSON.stringify(kept)) await keepDays(data, noted);
    return noted;
  }

  async #message(
    day: string,
    before: string | undefined,
    since: string | undefined,
  ): Promise<typeof DayOfUse.Type> {
    const { language, system, use } = this.#options;
    const start = startOf(day).toISOString();
    const from = since !== undefined && since > start ? since : start;
    const { tools, ...counted } = await use(from, startOf(day, 1).toISOString());
    return {
      day,
      first: firstOf(day, before),
      system: systemOf(system),
      language: language(),
      ...counted,
      tools: tools.filter(isTool),
    };
  }
}
