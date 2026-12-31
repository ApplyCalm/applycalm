// Desktop notifications (T3_FEATURES), as T3 Code's ThreadNotificationCoordinator tells of a
// thread: once for each thing an application waits on the person for, and never for what already
// waited as the app started. A press opens the application, or Your turn for several that began to
// wait within a short time (told-together.ts).
import { type Attention, attentionOf } from "@applycalm/core/attention";
import { waitsOrNext } from "@applycalm/core/next-step";
import { wake } from "@applycalm/core/settle";
import { Effect } from "effect";
import type { NoticeMode } from "../shared/settings.ts";
import type { WaitsNow } from "./waits-now.ts";
import type { Beside } from "./notice-words.ts";
import { toldTogether } from "./told-together.ts";
import type { Workspace } from "./workspace.ts";

export interface Banner {
  readonly close: () => void;
}

export interface NoticeOptions extends Again {
  readonly workspace: Workspace;
  readonly waits: WaitsNow;
  readonly mode: () => NoticeMode;
  /** Whether the person has the app's window in front, where the page itself shows what waits. */
  readonly inFront: () => boolean;
  readonly banner: (told: Told, press: () => void) => Banner;
  /** Draws one notification about `many` applications. */
  readonly several: (many: number, sound: boolean, press: () => void) => Banner;
  readonly beep: () => void;
  /** Opens the application of the notification pressed, or Your turn when it was about several. */
  readonly open: (application: number | undefined) => void;
  /** Runs `then` once others that begin to wait no longer share the last notification. */
  readonly together: (then: () => void) => void;
  /** Tells the page that `application` came back from its snooze or from Settled. */
  readonly woke: (application: number) => void;
}

/** What a look that failed needs, to run once more before the person hears of it. */
export interface Again {
  readonly failed: (error: unknown) => void;
  /** Runs `then` a moment later. */
  readonly later: (then: () => Promise<void>) => void;
}

/** What a banner says: about which application, what it waits on, and whether it makes a sound. */
export interface Told extends Pick<Attention, "kind" | Beside> {
  readonly application: number;
  readonly sound: boolean;
  readonly role: string | null;
  readonly company: string | null;
}

export interface Notices {
  /** Counts what waits on the person now as told, so a start tells of nothing old. */
  readonly prime: (applications: readonly number[]) => Promise<void>;
  /** Tells of what `application` waits on since its last change, once. */
  readonly changed: (application: number) => Promise<void>;
}

type Check = (application: number, stopped: (error: unknown) => void) => Promise<void>;

/**
 * Runs `check`, and a failed one once more in a moment. The person learns of a failure only when it
 * lasts: what failed with it, as their press, says so itself. A newer look that goes well saw all
 * the failed one missed, so it ends that wait.
 */
export function twice({ later, failed }: Again, check: Check): Notices["changed"] {
  let looks = 0;
  // Each application whose failed look runs once more, with the newest look that failed.
  const again = new Map<number, { newest: number }>();
  const wait = (application: number, look: number) => {
    const waits = { newest: look };
    again.set(application, waits);
    later(async () => {
      if (again.get(application) !== waits) return;
      again.delete(application);
      await check(application, failed);
    });
  };
  return async (application) => {
    looks += 1;
    const look = looks;
    let well = true;
    await check(application, () => {
      well = false;
      const waits = again.get(application);
      if (waits === undefined) wait(application, look);
      else waits.newest = Math.max(waits.newest, look);
    });
    const waits = again.get(application);
    if (well && waits !== undefined && waits.newest < look) again.delete(application);
  };
}

/** What waits as the app starts, by its keys. A failure whose retry stands in the line is old too,
 * should the person take it out again. */
export const oldNews = (application: number) =>
  Effect.gen(function* () {
    const waits = [yield* attentionOf(application), yield* waitsOrNext(application)];
    return waits.flatMap((one) => (one === undefined ? [] : [one.key]));
  });

export function notices(options: NoticeOptions): Notices {
  const { workspace } = options;
  const told = new Map<number, Set<string>>();
  // Reads are answered in the order of the changes, so an older one never tells of a card answered since.
  let last: Promise<void> = Promise.resolve();
  const count = (application: number, key: string) =>
    void told.set(application, (told.get(application) ?? new Set<string>()).add(key));
  const inTurn = (step: () => Promise<void>, stopped: (error: unknown) => void) => {
    last = last.then(step).catch(stopped);
    return last;
  };
  const banners = toldTogether({
    ...options,
    counted: count,
    together: (then) => {
      const again = () => options.later(() => inTurn(then, options.failed));
      options.together(() => void inTurn(then, again));
    },
  });
  const look = async (application: number) => {
    const waits = await options.waits(application);
    if (waits === undefined || waits.page === "taken") {
      banners.now(application);
      return;
    }
    if (told.get(application)?.has(waits.key) === true) {
      // It waits on something older again, so a banner of what is answered goes.
      banners.now(application, waits.key);
      return;
    }
    // What it waited on before it was put aside never wakes it, as T3 Code's sidebar has it.
    if (await workspace(wake(application))) options.woke(application);
    await banners.tell(application, waits);
  };
  const check: Check = (application, stopped) => inTurn(() => look(application), stopped);
  return {
    prime: async (applications) => {
      for (const application of applications) {
        for (const key of await workspace(oldNews(application))) count(application, key);
      }
    },
    changed: twice(options, check),
  };
}
