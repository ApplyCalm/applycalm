// Desktop notifications (T3_FEATURES), as T3 Code's ThreadNotificationCoordinator tells of a
// thread: once for each thing an application waits on the person for, and never for what already
// waited as the app started. A press opens the application.
import { listApplications } from "@applycalm/core/applications";
import { type Attention, attentionOf } from "@applycalm/core/attention";
import { wake } from "@applycalm/core/settle";
import type { NoticeMode } from "../shared/settings.ts";
import type { Workspace } from "./workspace.ts";

export interface Banner {
  readonly close: () => void;
}

export interface NoticeOptions {
  readonly workspace: Workspace;
  readonly mode: () => NoticeMode;
  /** Whether the person has the app's window in front, where the page itself shows what waits. */
  readonly inFront: () => boolean;
  readonly banner: (told: Told, press: () => void) => Banner;
  readonly beep: () => void;
  readonly open: (application: number) => void;
  /** Tells the page that `application` came back from its snooze or from Settled. */
  readonly woke: (application: number) => void;
  readonly failed: (error: unknown) => void;
}

/** What a banner says: about which application, what it waits on, and whether it makes a sound. */
export interface Told {
  readonly application: number;
  readonly kind: Attention["kind"];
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

export function notices(options: NoticeOptions): Notices {
  const { workspace, failed } = options;
  const told = new Map<number, Set<string>>();
  const banners = new Map<number, Banner>();
  // Reads are answered in the order of the changes, so an older one never tells of a card answered since.
  let last: Promise<void> = Promise.resolve();
  const close = (application: number) => {
    banners.get(application)?.close();
    banners.delete(application);
  };
  const isNew = (application: number, key: string): boolean => {
    const keys = told.get(application) ?? new Set<string>();
    if (keys.has(key)) return false;
    told.set(application, keys.add(key));
    return true;
  };
  const tell = async (application: number, kind: Attention["kind"]) => {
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
    const about = { role: named?.roleTitle ?? null, company: named?.company ?? null };
    banners.set(application, options.banner({ application, kind, sound, ...about }, press));
  };
  const look = async (application: number) => {
    const waits = await workspace(attentionOf(application));
    if (waits === undefined) {
      close(application);
      return;
    }
    if (!isNew(application, waits.key)) return;
    // What it waited on before it was put aside never wakes it, as T3 Code's sidebar has it.
    if (await workspace(wake(application))) options.woke(application);
    await tell(application, waits.kind);
  };
  return {
    prime: async (applications) => {
      for (const application of applications) {
        const waits = await workspace(attentionOf(application));
        if (waits !== undefined) isNew(application, waits.key);
      }
    },
    changed: (application) => {
      last = last.then(() => look(application)).catch(failed);
      return last;
    },
  };
}
