// The steps of the app's own update (ARCHITECTURE §9), as T3 Code's updateMachine.ts has them. The
// person presses to download and to install. Only the look for a newer version goes by itself.
import { type AppUpdate, isAfter, type UpdateStep } from "../shared/app-update.ts";
import type { UpdateNote } from "./update-note.ts";

/** What asks for the versions and brings one, which is electron-updater in the app. */
export interface UpdateEngine {
  /** The newest version when it is newer than this one. Rejects when the site gives no answer. */
  readonly newest: () => Promise<string | undefined>;
  /** Downloads the version `newest` told of last, checks its file, and tells how far it is. */
  readonly download: (told: (percent: number) => void) => Promise<void>;
}

export interface UpdateOptions {
  readonly current: string;
  readonly installs: AppUpdate["installs"];
  readonly engine: UpdateEngine;
  /** What the last start meant to install, kept over the restart. */
  readonly note: UpdateNote;
  readonly now: () => Date;
  /** Whether a restart may lose what is at work or open, as the person answers. */
  readonly agreed: () => Promise<boolean>;
  /** Ends the app and starts the version that was downloaded. */
  readonly leave: () => void;
  readonly changed: () => void;
}

export interface OwnUpdate {
  readonly view: () => AppUpdate;
  /** Reads what the last start left, and says so when the version it installed is not this one. */
  readonly started: () => Promise<void>;
  /** The person asks for a newer version, and hears of it too when no answer came. */
  readonly check: () => Promise<void>;
  /** The app asks by itself. Gives whether an answer came. */
  readonly look: () => Promise<boolean>;
  readonly download: () => Promise<void>;
  readonly restart: () => Promise<void>;
}

/** Whether an answer about the newest version may take the place of `step`. */
const waits = ({ kind }: UpdateStep) =>
  kind !== "downloading" && kind !== "ready" && kind !== "installing";

/** The step as it stands, and the one question to the site that every asker shares. */
function standing({ engine, changed, now }: UpdateOptions) {
  let step: UpdateStep = { kind: "idle" };
  let asking: Promise<string | undefined> | undefined;
  const go = (next: UpdateStep) => {
    step = next;
    changed();
  };
  const newest = () => go({ kind: "newest", at: now().toISOString() });
  return {
    // Read again after each wait, as the person can press meanwhile.
    at: () => step,
    go,
    newest,
    ask: () => {
      asking ??= engine.newest().finally(() => {
        asking = undefined;
      });
      return asking;
    },
    answered: (version: string | undefined) => {
      if (!waits(step)) return;
      if (version === undefined) newest();
      // What a try did not manage stays told while the same version is out.
      else if (step.kind !== "out" || step.version !== version) go({ kind: "out", version });
    },
  };
}
type Standing = ReturnType<typeof standing>;

function looks({ at, go, ask, answered }: Standing, installs: AppUpdate["installs"]) {
  const free = () => installs !== "nobody" && waits(at());
  const look = async (): Promise<boolean> => {
    if (!free()) return true;
    try {
      answered(await ask());
      return true;
    } catch {
      // Nobody asked, so nobody hears of it. The next look comes sooner instead.
      return false;
    }
  };
  return {
    look,
    check: async () => {
      if (!free() || at().kind === "checking") return;
      // The version the app knows of stays in reach, also when no answer comes.
      if (at().kind === "out") {
        await look();
        return;
      }
      go({ kind: "checking" });
      try {
        answered(await ask());
      } catch {
        if (at().kind === "checking") go({ kind: "unanswered" });
      }
    },
  };
}

const brings =
  ({ at, go, ask, newest }: Standing, engine: UpdateEngine) =>
  async () => {
    const had = at();
    if (had.kind !== "out") return;
    let { version } = had;
    const told = (percent: number) => {
      const step = at();
      if (step.kind === "downloading" && step.percent !== percent) go({ ...step, percent });
    };
    go({ kind: "downloading", version, percent: 0 });
    try {
      // A newer one may be out since the app looked, and one install then does for both.
      const latest = await ask();
      if (latest === undefined) return newest();
      version = latest;
      go({ kind: "downloading", version, percent: 0 });
      await engine.download(told);
      go({ kind: "ready", version });
    } catch {
      go({ kind: "out", version, failed: "download" });
    }
  };

export function ownUpdate(options: UpdateOptions): OwnUpdate {
  const { current, installs, engine, note, agreed, leave } = options;
  const steps = standing(options);
  const { at, go } = steps;
  const download = brings(steps, engine);
  let leaving = false;
  return {
    view: () => ({ current, installs, step: at() }),
    ...looks(steps, installs),
    download: async () => {
      if (installs === "app") await download();
    },
    started: async () => {
      const meant = await note.take();
      if (meant !== undefined && isAfter(meant, current))
        go({ kind: "out", version: meant, failed: "install" });
    },
    restart: async () => {
      const had = at();
      if (had.kind !== "ready" || leaving) return;
      leaving = true;
      try {
        if (!(await agreed())) return;
        await note.keep(had.version);
        go({ kind: "installing", version: had.version });
        leave();
      } catch {
        go({ kind: "out", version: had.version, failed: "install" });
      } finally {
        leaving = false;
      }
    },
  };
}

const HOUR_MS = 60 * 60_000;
const LOOKS_A_DAY = 24;

/**
 * Looks once a day, and each hour until an answer comes. `may` is asked before each look, so it
 * starts within the hour once the person turns the switch on. Gives one hour's turn, for the timer
 * that calls it.
 */
export function dailyLook(look: () => Promise<boolean>, may: () => boolean) {
  let left = 0;
  return async (): Promise<void> => {
    if (left > 0) {
      left -= 1;
      return;
    }
    if (!may()) return;
    if (await look()) left = LOOKS_A_DAY - 1;
  };
}

export const LOOK_AGAIN_MS = HOUR_MS;
