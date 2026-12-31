// What this computer tells ApplyCalm's own server for a person who turned that on: each day of use
// once it is over, as numbers with no name in them (packages/server-contract/src/counts.ts). While
// it is off, nothing is kept and nothing goes out.
import type { useBetween } from "@applycalm/core/day-of-use";
import { type DayOfUse, Tool } from "@applycalm/server-contract/counts";
import { type Effect, Schema } from "effect";
import type { Language } from "../shared/languages.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { SendDay } from "./server-counts.ts";
import { daysIn, forgetDays, type Going, keepDays, type KeptDays } from "./use-counts-file.ts";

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
  /** Of the app that runs now. */
  readonly version: string;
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
  /** Grows with each choice, so one that waits while a later one was made does nothing. */
  #choice = 0;

  constructor(options: UseCountsOptions) {
    this.#options = options;
  }

  /** The app starts, and the person had turned it on before. */
  goesOn(): void {
    this.#on = true;
  }

  /** The person turned it on or off. Neither leaves anything of what waited before. */
  turned(on: boolean): Promise<void> {
    // At once, as a day may be on its way and the ones behind it must not follow.
    this.#on = false;
    const mine = (this.#choice += 1);
    return this.#steps.inTurn(async () => {
      if (mine !== this.#choice) return;
      const { data } = this.#options;
      if (on) await keepDays(data, this.#noted(this.#fresh()));
      else await forgetDays(data);
      this.#on = on && mine === this.#choice;
    });
  }

  /** Notes today as a day of use, and sends each day before it that waits. */
  look(): Promise<void> {
    return this.#steps.inTurn(async () => {
      if (!this.#on) return;
      const { data, now, send } = this.#options;
      const before = (await daysIn(data)) ?? this.#fresh();
      let kept = this.#noted(before);
      if (JSON.stringify(kept) !== JSON.stringify(before)) await keepDays(data, kept);
      for (const going of kept.waiting.slice(0, -1)) {
        const [, next] = kept.waiting;
        if (next === undefined || going.day >= dayOf(now())) return;
        const message = await this.#message(going, next.from, kept.sent);
        if (!this.#on || !(await send(message))) return;
        kept = { ...kept, waiting: kept.waiting.slice(1), sent: going.day };
        await keepDays(data, kept);
      }
    });
  }

  /** What today comes to so far, in the words that go out for a day. Nothing is kept or sent. */
  async today(): Promise<typeof DayOfUse.Type> {
    const { data, now } = this.#options;
    const since = startOf(dayOf(now())).toISOString();
    const { waiting, sent } = this.#noted((await daysIn(data)) ?? { since, waiting: [] });
    const going = waiting.at(-1) ?? this.#begins(since);
    return this.#message(going, startOf(going.day, 1).toISOString(), waiting.at(-2)?.day ?? sent);
  }

  #fresh(): KeptDays {
    return { since: this.#options.now().toISOString(), waiting: [] };
  }

  /** Today as a day of use that begins now, with nothing in it from before `since`. */
  #begins(since: string): Going {
    const { now, version } = this.#options;
    const day = dayOf(now());
    const start = startOf(day).toISOString();
    return { day, from: since > start ? since : start, version };
  }

  /** `kept` with today in it, unless that day was counted already. */
  #noted(kept: KeptDays): KeptDays {
    const now = this.#options.now().toISOString();
    // A clock that was ahead as the person turned it on would leave out every day until then.
    const since = kept.since > now ? now : kept.since;
    const today = this.#begins(since);
    const oldest = dayOf(startOf(today.day, -DAYS_KEPT));
    // A clock that is further ahead than a time zone can be was wrong when it named that day.
    const tomorrow = dayOf(startOf(today.day, 1));
    const waiting = kept.waiting.filter(({ day }) => day >= oldest && day <= tomorrow);
    const last = waiting.at(-1);
    if (last?.day === today.day) {
      const { version } = today;
      return { ...kept, since, waiting: [...waiting.slice(0, -1), { ...last, version }] };
    }
    // The day comes again for a person who travels west. It goes on as part of the one begun.
    const latest = last?.day ?? kept.sent;
    const again = latest !== undefined && latest >= today.day && latest <= tomorrow;
    return { ...kept, since, waiting: again ? waiting : [...waiting, today] };
  }

  async #message(
    { day, from, version }: Going,
    to: string,
    before: string | undefined,
  ): Promise<typeof DayOfUse.Type> {
    const { language, system, use } = this.#options;
    const { tools, ...counted } = await use(from, to);
    return {
      day,
      version,
      first: firstOf(day, before),
      system: systemOf(system),
      language: language(),
      ...counted,
      tools: tools.filter(isTool),
    };
  }
}
