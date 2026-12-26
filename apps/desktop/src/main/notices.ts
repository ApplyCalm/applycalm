// Desktop notifications (T3_FEATURES), as T3 Code's ThreadNotificationCoordinator tells of a
// thread: once for each thing an application waits on the person for, and never for what already
// waited as the app started. A press opens the application.
import { listApplications } from "@applycalm/core/applications";
import { type Attention, attentionOf } from "@applycalm/core/attention";
import { waitsOrNext } from "@applycalm/core/next-step";
import { wake } from "@applycalm/core/settle";
import { Effect } from "effect";
import type { NoticeMode } from "../shared/settings.ts";
import type { WaitsNow } from "./waits-now.ts";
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
  readonly beep: () => void;
  readonly open: (application: number) => void;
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
export interface Told extends Pick<Attention, "kind" | "otherSite" | "suggestion"> {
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

/** What the words of a banner need beside the kind of a wait. */
const besideKind = ({ otherSite, suggestion }: Attention) => ({
  ...(otherSite === true ? { otherSite } : {}),
  ...(suggestion === true ? { suggestion } : {}),
});

/** What waits as the app starts, by its keys. A failure whose retry stands in the line is old too,
 * should the person take it out again. */
const oldNews = (application: number) =>
  Effect.gen(function* () {
    const waits = [yield* attentionOf(application), yield* waitsOrNext(application)];
    return waits.flatMap((one) => (one === undefined ? [] : [one.key]));
  });

export function notices(options: NoticeOptions): Notices {
  const { workspace } = options;
  const told = new Map<number, Set<string>>();
  // Each banner with the key of the wait it tells of.
  const banners = new Map<number, Banner & { readonly key: string }>();
  // Reads are answered in the order of the changes, so an older one never tells of a card answered since.
  let last: Promise<void> = Promise.resolve();
  const close = (application: number) => {
    banners.get(application)?.close();
    banners.delete(application);
  };
  const count = (application: number, key: string) =>
    told.set(application, (told.get(application) ?? new Set<string>()).add(key));
  const tell = async (application: number, waits: Attention) => {
    const { kind, key } = waits;
    const mode = options.mode();
    const sound = mode === "sound" || mode === "both";
    close(application);
    if (options.inFront() || mode === "sound") {
      if (sound) options.beep();
      return;
    }
    if (mode === "off") return;
    const press = () => {
      close(application);
      options.open(application);
    };
    const named = (await workspace(listApplications)).find(({ id }) => id === application);
    const { roleTitle: role = null, company = null } = named ?? {};
    const about = { role, company, ...besideKind(waits) };
    const { close: shut } = options.banner({ application, kind, sound, ...about }, press);
    banners.set(application, { key, close: shut });
  };
  const look = async (application: number) => {
    const waits = await options.waits(application);
    if (waits === undefined || waits.page === "taken") {
      close(application);
      return;
    }
    if (told.get(application)?.has(waits.key) === true) {
      // It waits on something older again, so a banner of what is answered goes.
      if (banners.get(application)?.key !== waits.key) close(application);
      return;
    }
    // What it waited on before it was put aside never wakes it, as T3 Code's sidebar has it.
    if (await workspace(wake(application))) options.woke(application);
    await tell(application, waits);
    // Counted last, so a check that failed on the way tells of it the next time.
    count(application, waits.key);
  };
  const check: Check = (application, stopped) => {
    last = last.then(() => look(application)).catch(stopped);
    return last;
  };
  return {
    prime: async (applications) => {
      for (const application of applications) {
        for (const key of await workspace(oldNews(application))) count(application, key);
      }
    },
    changed: twice(options, check),
  };
}
