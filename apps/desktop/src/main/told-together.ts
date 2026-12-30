// The notifications that stand, one for each application or one for several: what begins to wait
// soon after a notification for another application waits, and then all of it shares one.
import type { Attention } from "@applycalm/core/attention";
import { listApplications } from "@applycalm/core/applications";
import { resting } from "@applycalm/core/settle";
import { besideKind } from "./notice-words.ts";
import type { Banner, NoticeOptions } from "./notices.ts";

export interface TogetherOptions extends Pick<
  NoticeOptions,
  "workspace" | "waits" | "mode" | "inFront" | "banner" | "several" | "beep" | "open"
> {
  /** `application` needs no other look at what it waits on by `key`. */
  readonly counted: (application: number, key: string) => void;
  /** Runs `then` once others that begin to wait no longer share the last notification. */
  readonly together: (then: () => Promise<void>) => void;
}

/** What each application waits on, by its id. */
type Waits = Map<number, Attention>;

interface Standing extends Banner {
  /** Those of its applications that still wait. */
  readonly about: Waits;
}

export interface ToldTogether {
  /** Tells of `application`, or keeps it for the notification it shares with others. */
  readonly tell: (application: number, waits: Attention) => Promise<void>;
  /** `application` waits on `key`, or on nothing, so what says otherwise of it goes. */
  readonly now: (application: number, key?: string) => void;
}

/** Reads what the notification about `told` says, and gives the way to draw it. */
async function bannerOf(
  { workspace, banner, several }: TogetherOptions,
  told: Waits,
  sound: boolean,
): Promise<(press: () => void) => Banner> {
  const [first, ...others] = told;
  if (first === undefined || others.length > 0) return (press) => several(told.size, sound, press);
  const [application, waits] = first;
  const named = (await workspace(listApplications)).find(({ id }) => id === application);
  const { roleTitle: role = null, company = null } = named ?? {};
  const one = { application, kind: waits.kind, sound, role, company, ...besideKind(waits) };
  return (press) => banner(one, press);
}

/** Reads which of `applications` wait now. One the person put aside since is told of no more. */
async function stillWaiting(
  { workspace, waits }: TogetherOptions,
  applications: ReadonlySet<number>,
): Promise<Waits> {
  const still: Waits = new Map();
  if (applications.size === 0) return still;
  const aside = await workspace(resting);
  for (const id of applications) {
    const one = aside.has(id) ? undefined : await waits(id);
    if (one !== undefined && one.page !== "taken") still.set(id, one);
  }
  return still;
}

/** How the person wants to be told at this moment. */
const wayNow = ({ mode, inFront }: TogetherOptions) => {
  const chosen = mode();
  return {
    sound: chosen === "sound" || chosen === "both",
    draws: !inFront() && (chosen === "banner" || chosen === "both"),
  };
};

/** The notifications on the screen. `after` hears of each new one. */
function standingOnes(options: TogetherOptions, after: (one: Standing) => void) {
  const standing = new Map<number, Standing>();
  const shut = (application: number) => {
    const one = standing.get(application);
    standing.delete(application);
    one?.about.delete(application);
    if (one?.about.size === 0) one.close();
  };
  const draw = async (told: Waits, sound: boolean) => {
    const about = new Map(told);
    const press = () => {
      const [application, ...others] = about.keys();
      for (const id of about.keys()) shut(id);
      options.open(others.length === 0 ? application : undefined);
    };
    const show = await bannerOf(options, told, sound);
    for (const id of told.keys()) shut(id);
    const drawn = { about, ...show(press) };
    for (const id of told.keys()) standing.set(id, drawn);
    after(drawn);
  };
  return {
    shut,
    keyOf: (application: number) => standing.get(application)?.about.get(application)?.key,
    /** Tells of all of `told` at once, in the way the person chose. */
    show: async (told: Waits) => {
      const { sound, draws } = wayNow(options);
      if (draws) await draw(told, sound);
      else {
        for (const id of told.keys()) shut(id);
        if (sound) options.beep();
      }
      // Counted last, so a check that failed on the way tells of it the next time.
      for (const [id, { key }] of told) options.counted(id, key);
    },
  };
}

export function toldTogether(options: TogetherOptions): ToldTogether {
  // What began to wait soon after the newest notification, by the keys of all it asked since. One
  // answered since leaves an older one to tell of.
  const held = new Map<number, Set<string>>();
  // The newest notification, until others no longer share the next one with it.
  let newest: Standing | undefined;

  /** Tells of what waits since `one`, which it takes the place of. It can run again after a failure. */
  const share = async (one: Standing) => {
    if (newest === one) newest = undefined;
    if (newest !== undefined || held.size === 0) return;
    const all = new Set([...one.about.keys(), ...held.keys()]);
    const still = await stillWaiting(options, all);
    const fresh = [...still].some(([id, { key }]) => held.get(id)?.has(key) === true);
    // In front, the page shows it already, and a late sound would tell of nothing new.
    if (fresh && !options.inFront()) {
      await shown.show(still);
      for (const id of all) if (!still.has(id)) shown.shut(id);
    }
    held.clear();
  };
  const shown = standingOnes(options, (one) => {
    newest = one;
    options.together(() => share(one));
  });
  /** Whether the newest notification, or what waits since, is about another application. */
  const joins = (application: number) =>
    newest !== undefined &&
    [...newest.about.keys(), ...held.keys()].some((id) => id !== application);
  return {
    now: (application, key) => {
      if (key === undefined || held.get(application)?.has(key) !== true) held.delete(application);
      if (shown.keyOf(application) !== key) shown.shut(application);
    },
    tell: async (application, waits) => {
      if (wayNow(options).draws && joins(application)) {
        shown.shut(application);
        held.set(application, (held.get(application) ?? new Set<string>()).add(waits.key));
        options.counted(application, waits.key);
        return;
      }
      // Others that wait for no notification to share are those whose shared one failed.
      const others = new Set(newest === undefined ? held.keys() : []);
      others.delete(application);
      const still = await stillWaiting(options, others);
      await shown.show(still.set(application, waits));
      for (const id of [application, ...others]) held.delete(id);
    },
  };
}
