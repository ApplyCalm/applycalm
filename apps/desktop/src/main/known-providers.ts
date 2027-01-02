// Keeps the last answer of each provider's check in one small file, so the list is there on the
// first frame, as T3 Code's providerStatusCache.ts does. An answer about another tool, version or
// home than the one there now is dropped.
import { readFileSync, renameSync } from "node:fs";
import { isMissing, writePrivateFileSync } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import {
  type KnownEntry,
  KnownEntrySchema,
  type KnownProviders,
  showsSignIn,
  type Trouble,
  troubleIn,
} from "../shared/known-providers.ts";
import type { ProviderId, ToolKey } from "../shared/providers.ts";

/** Which tool in which home an answer is about. Another one there now makes the answer stale. */
export const StampSchema = Schema.Struct({
  /** The tool's file, past every link, or null when none was found. */
  tool: Schema.NullOr(Schema.String),
  changed: Schema.Number,
  size: Schema.Number,
  home: Schema.String,
  /** The home alone, whatever is typed for the tool. A file from before has none. */
  folder: Schema.optionalKey(Schema.String),
  /** What it is signed in with, the same for setups that share it. A file from before has none. */
  signIn: Schema.optionalKey(Schema.String),
});
export type Stamp = typeof StampSchema.Type;

const Kept = Schema.Struct({
  stamp: StampSchema,
  entry: KnownEntrySchema,
  /** The version of the tool the answer is of, once a check said it. */
  version: Schema.optionalKey(Schema.String),
  /** Which answer it was, counted over every start. A file from before has none. */
  turn: Schema.optionalKey(Schema.Number),
});
type Kept = typeof Kept.Type;
const FileSchema = Schema.Struct({ version: Schema.Literal(1), kept: Schema.Array(Kept) });
const readFileJson = Schema.decodeUnknownOption(Schema.fromJsonString(FileSchema));

interface KnownOptions {
  readonly file: string;
  /** What is there now for a provider's setup, its own for null, or undefined for no such setup. */
  readonly stampOf: (provider: ProviderId, account: string | null) => Stamp | undefined;
  /** Hears that a check found someone signed in to a setup. */
  readonly signedInTo?: (provider: ProviderId, account: string | null) => void;
  /** Reports a file that could not be read or written. The app goes on without it. */
  readonly failed: (error: unknown) => void;
  /** Aborted as the app quits, when a check it cut short says nothing about the tool. */
  readonly quitting: AbortSignal;
}

const MODEL_PROVIDERS = { codex: "codex", pi: "pi", openCode: "opencode" } as const;

function providerOf(entry: KnownEntry): ProviderId {
  if (entry.kind === "tool") return entry.overview.id;
  return "provider" in entry ? entry.provider : MODEL_PROVIDERS[entry.kind];
}

const accountIn = (entry: KnownEntry): string | null =>
  (entry.kind === "tool" ? entry.overview.account : entry.account) ?? null;

const keyFor = (kind: KnownEntry["kind"], provider: ProviderId, account: string | null = null) =>
  [kind, provider, account ?? ""].join("\n");

const vendorOf = (entry: KnownEntry) => ("vendor" in entry ? entry.vendor : undefined);

const keyOf = (entry: KnownEntry) => {
  const key = keyFor(entry.kind, providerOf(entry), accountIn(entry));
  const vendor = vendorOf(entry);
  return vendor === undefined ? key : `${key}\n${vendor}`;
};

/** Whether `entry` is of that setup of `provider`, its own for null. */
export const ofSetup = (entry: KnownEntry, provider: ProviderId, account: string | null) =>
  providerOf(entry) === provider && accountIn(entry) === account;

/** Whether `entry`, which a newer check gave, says of itself whether `refusal` still holds. */
function settles(entry: KnownEntry, refusal: KnownEntry): boolean {
  // A tool's version tells nothing of the sign-in.
  if (entry.kind === "tool" || entry.kind === "refused") return false;
  // A Codex check that failed never came to the sign-in.
  if (entry.kind === "codex" && troubleIn(refusal) === "signedOut")
    return troubleIn(entry) !== undefined || showsSignIn(entry);
  const vendor = vendorOf(refusal);
  if (vendor === undefined || !("models" in entry)) return true;
  return entry.models.some(({ id }) => id.startsWith(`${vendor}/`));
}

const sameFile = (one: Stamp, other: Stamp) =>
  one.tool === other.tool && one.changed === other.changed && one.size === other.size;

/** Whether both are signed in as one, so that what one is told holds for the other. */
const sameSignIn = (one: Stamp | undefined, other: Stamp | undefined) =>
  one?.signIn !== undefined && one.signIn === other?.signIn;

/** Whether both run in one home, where a sign-in goes, whatever is typed for either. */
const sameHome = (one: Stamp | undefined, other: Stamp | undefined) =>
  one !== undefined &&
  other !== undefined &&
  (one.home === other.home || (one.folder !== undefined && one.folder === other.folder));

const same = (one: Stamp | undefined, other: Stamp | undefined) =>
  one !== undefined && other !== undefined && sameFile(one, other) && one.home === other.home;

function saved({ file, failed }: KnownOptions): readonly Kept[] {
  try {
    // A file this version cannot read holds nothing the next check does not say again.
    return Option.getOrUndefined(readFileJson(readFileSync(file, "utf8")))?.kept ?? [];
  } catch (error) {
    if (!isMissing(error)) failed(error);
    return [];
  }
}

function save({ file, failed }: KnownOptions, kept: readonly Kept[]): void {
  try {
    const next = `${file}.next`;
    writePrivateFileSync(next, Buffer.from(`${JSON.stringify({ version: 1, kept })}\n`));
    renameSync(next, file);
  } catch (error) {
    failed(error);
  }
}

/** Takes the answer of a check that began when it was made, or nothing when the check gave none. */
export type Told = (entry: KnownEntry | undefined) => void;

/**
 * Keeps an answer with the version it is of. A tool behind an unchanged file, such as a version
 * manager's, can still be another version, and what the older one said goes.
 */
function byVersion(all: Map<string, Kept>) {
  let turn = Math.max(0, ...[...all.values()].map((kept) => kept.turn ?? 0));
  const cameAt = new Map<string, number>();
  /** `version` answered a check from turn `began`, so what came since then is that version's. */
  const found = (provider: ProviderId, tool: Stamp, version: string, began: number) => {
    for (const [key, kept] of all) {
      if (kept.entry.kind === "tool" || providerOf(kept.entry) !== provider) continue;
      // Another setup of the provider can run another tool.
      if (!sameFile(kept.stamp, tool)) continue;
      const since = (cameAt.get(key) ?? 0) > began;
      if (since || kept.version === undefined) all.set(key, { ...kept, version });
      else if (kept.version !== version) all.delete(key);
    }
  };
  return {
    begin: () => ++turn,
    /** Whether the answer of `key` came after turn `began`. */
    since: (key: string, began: number) => (cameAt.get(key) ?? 0) > began,
    keep: (stamp: Stamp, entry: KnownEntry, began: number) => {
      const own = keyOf(entry);
      const said = "overview" in entry ? entry.overview.version : "";
      const tool = (account: string | null) => all.get(keyFor("tool", providerOf(entry), account));
      // A Codex account's tool is checked with Codex's own.
      const last = tool(accountIn(entry)) ?? tool(null);
      // A check that could not read the version leaves the one from before, of the same file.
      const version = said || (last && sameFile(last.stamp, stamp) ? last.version : undefined);
      if (said !== "") found(providerOf(entry), stamp, said, began);
      cameAt.set(own, ++turn);
      all.set(own, { stamp, entry, turn, ...(version === undefined ? {} : { version }) });
    },
  };
}

/** When someone last changed the sign-in of each home, by the turns of `versions`. */
function signIns({ begin }: Pick<ReturnType<typeof byVersion>, "begin">) {
  const all = new Map<string, { readonly provider: ProviderId; of: InHome; at: number }>();
  return {
    changed: (provider: ProviderId, home: string, of: InHome) =>
      void all.set(`${provider}\n${home}`, { provider, of, at: begin() }),
    /** Whether that of `stamp`'s home changed after turn `began`. */
    since: (provider: ProviderId, stamp: Stamp, began: number) =>
      [...all.values()].some((one) => one.provider === provider && one.at > began && one.of(stamp)),
  };
}
type InHome = (stamp: Stamp) => boolean;

/** The answers kept, what drops them, and who hears of each change. */
function keeping(options: KnownOptions) {
  const { stampOf } = options;
  const all = new Map(saved(options).map((kept) => [keyOf(kept.entry), kept]));
  const listeners = new Set<(known: KnownProviders) => void>();

  /** The answers that still hold. The others leave the memory, and the file with its next write. */
  const now = (): KnownProviders => {
    for (const [key, { stamp, entry }] of all)
      if (!same(stamp, stampOf(providerOf(entry), accountIn(entry)))) all.delete(key);
    return [...all.values()].map(({ entry }) => entry);
  };

  const changed = () => {
    const known = now();
    save(options, [...all.values()]);
    for (const listener of listeners) listener(known);
  };

  /** Drops what `which` holds, and answers whether there was any. */
  const drop = (which: (kept: Kept) => boolean) => {
    const gone = [...all].filter(([, kept]) => which(kept));
    for (const [key] of gone) all.delete(key);
    return gone.length > 0;
  };

  return { all, listeners, now, changed, drop };
}

/** With `own` the asker changes the sign-in itself first, and its check follows that. */
type Asking = (provider: ProviderId, account?: string | null, own?: "own") => Told;

interface Turns {
  readonly versions: ReturnType<typeof byVersion>;
  readonly signedIn: ReturnType<typeof signIns>;
  readonly asking: Asking;
}

type Refusal = Extract<KnownEntry, { readonly kind: "refused" }>;

const refusalOf = (
  provider: ProviderId,
  account: string | null,
  of: Pick<Refusal, "why" | "vendor">,
): Refusal => ({ kind: "refused", provider, ...(account === null ? {} : { account }), ...of });

/** Notes the setup a run starts with, for what the run tells of that setup alone. */
const runsTell =
  (
    { stampOf }: KnownOptions,
    { all, changed, drop }: ReturnType<typeof keeping>,
    { versions, signedIn, asking }: Turns,
  ) =>
  (provider: ProviderId, account: string | null, vendor?: string) => {
    const stamp = stampOf(provider, account);
    const told = asking(provider, account);
    const began = versions.begin();
    const since = ({ entry }: Kept) => versions.since(keyOf(entry), began);
    const ofRun = (kept: Kept) => ofSetup(kept.entry, provider, account) && same(kept.stamp, stamp);
    const warns = (kept: Kept) =>
      troubleIn(kept.entry) !== undefined &&
      (vendorOf(kept.entry) ?? vendor) === vendor &&
      ofRun(kept);
    /** Whether it says that nobody is signed in to the account this run worked with. */
    const shares = (kept: Kept) =>
      troubleIn(kept.entry) === "signedOut" &&
      (vendorOf(kept.entry) ?? vendor) === vendor &&
      providerOf(kept.entry) === provider &&
      sameSignIn(kept.stamp, stamp);
    /** Whether something newer than the run says otherwise than `refusal`. */
    const outdated = (refusal: Refusal) => {
      if (refusal.why === "signedOut" && stamp && signedIn.since(provider, stamp, began))
        return true;
      const contradicts = (kept: Kept) =>
        troubleIn(kept.entry) !== refusal.why && settles(kept.entry, refusal);
      return [...all.values()].some((kept) => since(kept) && ofRun(kept) && contradicts(kept));
    };
    return {
      /** Keeps why it could not start, until a check or a run says otherwise. */
      refused: (why: Trouble) => {
        // Codex says so too when it is there and only slow to answer.
        if (why === "missing" && provider === "codex" && stamp?.tool) return;
        const whose = vendor === undefined || why === "missing" ? {} : { vendor };
        const refusal = refusalOf(provider, account, { ...whose, why });
        if (outdated(refusal)) return;
        // What an earlier check said of the sign-in is over. Another company's key can still work.
        if (!("vendor" in whose)) drop((kept) => kept.entry.kind !== "tool" && ofRun(kept));
        told(refusal);
      },
      /** Drops what said before it began that it can't run, for each setup on its sign-in. */
      worked: () => {
        if (drop((kept) => (warns(kept) || shares(kept)) && !since(kept))) changed();
      },
    };
  };

/** Whether `entry` says more than what tool is there, and so holds for one sign-in alone. */
const ofSignIn = (entry: KnownEntry) => entry.kind !== "tool" && troubleIn(entry) !== "missing";

/** Notes which tool and home a check asks, for what it answers. */
const asks =
  (
    options: KnownOptions,
    { all, changed }: ReturnType<typeof keeping>,
    { versions, signedIn }: Omit<Turns, "asking">,
  ): Asking =>
  (provider, account = null, own) => {
    const stamp = options.stampOf(provider, account);
    const began = versions.begin();
    /** Whether `entry` ends what `kept` says, which another setup on the sign-in can be told too. */
    const ends = (entry: KnownEntry, { entry: before, stamp: of }: Kept) =>
      (before.kind === "refused" && ofSetup(before, provider, account) && settles(entry, before)) ||
      (troubleIn(before) === "signedOut" &&
        keyOf(before) !== keyOf(entry) &&
        providerOf(before) === provider &&
        sameSignIn(of, stamp) &&
        showsSignIn(entry, vendorOf(before)));
    return (entry) => {
      if (options.quitting.aborted) return;
      if (entry === undefined || stamp === undefined) return;
      // The tool or the account changed while the check ran, so its answer is about neither, and
      // what was known of the old one goes.
      if (!same(stamp, options.stampOf(provider, account))) return changed();
      // It is of the account that was there before someone signed in or out.
      if (own === undefined && ofSignIn(entry) && signedIn.since(provider, stamp, began)) return;
      const settled = [...all].filter(([, kept]) => ends(entry, kept));
      // A run refused while the check was under way is the newer word.
      const newer = settled.filter(([key]) => versions.since(key, began));
      for (const [key] of settled) if (!versions.since(key, began)) all.delete(key);
      const before = all.get(keyOf(entry))?.entry;
      const wasOut = before !== undefined && troubleIn(before) === "signedOut";
      versions.keep(stamp, entry, began);
      // A failed check takes the place of the one that found nobody signed in, which still holds.
      if (wasOut && troubleIn(entry) === undefined && !showsSignIn(entry))
        versions.keep(stamp, refusalOf(provider, account, { why: "signedOut" }), began);
      for (const [, { stamp: of, entry: refusal }] of newer) versions.keep(of, refusal, began);
      changed();
      if (newer.length === 0 && showsSignIn(entry)) options.signedInTo?.(provider, account);
    };
  };

export function knownProviders(options: KnownOptions) {
  const { stampOf } = options;
  const answers = keeping(options);
  const { all, listeners, now, changed, drop } = answers;
  const versions = byVersion(all);
  const signedIn = signIns(versions);

  const asking = asks(options, answers, { versions, signedIn });

  return {
    now,
    /** The same, the oldest answer first, so the last one about an account is the newest. */
    byAge: (): KnownProviders => {
      now();
      const oldest = [...all.values()].toSorted((a, b) => (a.turn ?? 0) - (b.turn ?? 0));
      return oldest.map(({ entry }) => entry);
    },
    /** Notes which tool and home a check asks, for what it answers. */
    asking,
    running: runsTell(options, answers, { versions, signedIn, asking }),
    /**
     * Drops the answers about the setup of `key`, or only those of one `kind`, whose check failed. Such
     * a check says nothing of who is signed in, so that nobody was stays.
     */
    forget: (key: ToolKey, kind?: KnownEntry["kind"]) => {
      const about = ({ entry }: Kept) =>
        (accountIn(entry) ?? providerOf(entry)) === key &&
        (kind === undefined || (entry.kind === kind && troubleIn(entry) !== "signedOut"));
      if (drop(about)) changed();
    },
    /**
     * Drops what was read of the sign-in someone changed, in every setup on its home. Until a check
     * says who is there, "unchecked" leaves that nobody was signed in. "confirmed" drops that alone.
     */
    signInChanged: (
      provider: ProviderId,
      account: string | null = null,
      to?: "signedOut" | "unchecked" | "confirmed",
    ) => {
      const current = stampOf(provider, account);
      const inHome = (stamp: Stamp) => sameHome(stamp, current);
      const goes = (entry: KnownEntry) =>
        to === undefined ||
        to === "signedOut" ||
        (troubleIn(entry) === "signedOut") === (to === "confirmed");
      if (current !== undefined) signedIn.changed(provider, current.home, inHome);
      const about = ({ entry, stamp }: Kept) =>
        entry.kind !== "tool" && providerOf(entry) === provider && inHome(stamp) && goes(entry);
      if (drop(about)) changed();
    },
    /** Drops the answers of a setup that is no longer in Settings. */
    accountGone: (account: string) => {
      if (drop(({ entry }) => accountIn(entry) === account)) changed();
    },
    /** Calls `listener` with all that is known after each change. Answers how to stop. */
    hear: (listener: (known: KnownProviders) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type KnownStore = ReturnType<typeof knownProviders>;
