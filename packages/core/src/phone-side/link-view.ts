// What the screens show of the phone's one computer and of the connection to it.
import type { NeedsYou } from "../phone-link/messages.ts";
import type { CallOver } from "./call.ts";
import type { Kept } from "./kept.ts";

/**
 * Why pairing failed. `codeRefused` is a wrong, used or expired code, which the computer does not
 * tell apart, and `refused` is the person's own answer there.
 */
export type PairingFailure = CallOver | "codeRefused" | "refused" | "notSaved";

/** `away` stays until the computer answers, and `calling` is a first try or one asked for. */
export type Connection = "calling" | "open" | "away" | "updatePhone" | "updateComputer";

export interface Paired {
  readonly state: "paired";
  readonly connection: Connection;
  readonly host: string;
  /** Whether the phone has the computer through ApplyCalm's own server, from another network. */
  readonly throughServer?: true;
  /** Whether the phone has a key for that. */
  readonly canMeet?: true;
  /** Whether the server said that this app is too old for it. */
  readonly tooOldForServer?: true;
  /** What the computer calls itself, once it said so. */
  readonly name?: string;
  /** What the computer calls this phone, once it said so. */
  readonly phone?: string;
  /** Undefined until the computer said what waits, since the app started. */
  readonly waiting: NeedsYou["waiting"] | undefined;
  readonly line?: NeedsYou["line"];
  readonly atWork?: NeedsYou["atWork"];
  readonly newJobs?: NeedsYou["newJobs"];
  /** The import of a CV that is open there. */
  readonly cvImport?: NeedsYou["cvImport"];
  /** Whether that list is from before the connection was lost. */
  readonly old: boolean;
}

export type LinkView =
  | { readonly state: "starting" }
  /** The phone's safe did not give back what it holds. */
  | { readonly state: "unreadable" }
  | { readonly state: "alone"; readonly removed: boolean }
  | { readonly state: "pairing"; readonly digits: string | undefined }
  | { readonly state: "pairingFailed"; readonly why: PairingFailure }
  | Paired;

export interface PairedChange {
  readonly connection?: Connection;
  readonly said?: NeedsYou;
}

/** What the connection knows of the computer besides what it says of its applications. */
interface Known {
  readonly kept: Kept | undefined;
  /** The address that answered last. */
  readonly host: string | undefined;
  readonly there: boolean;
  readonly tooOld: boolean;
  readonly phone: string | undefined;
  /** Whether the computer said what waits on this connection. */
  readonly listed: boolean;
}

/** What shows of the computer after `change`, where `before` showed. */
export function pairedAfter(
  before: Paired | undefined,
  change: PairedChange,
  { kept, host, there, tooOld, phone, listed }: Known,
): Paired {
  const { waiting, line, atWork, newJobs, cvImport } = change.said ?? before ?? {};
  return {
    state: "paired",
    connection: change.connection ?? before?.connection ?? "calling",
    host: host ?? kept?.hosts[0] ?? "",
    ...(there ? { throughServer: true } : {}),
    ...(kept?.meet === undefined ? {} : { canMeet: true }),
    ...(tooOld ? { tooOldForServer: true } : {}),
    ...(kept?.name === undefined ? {} : { name: kept.name }),
    ...(phone === undefined ? {} : { phone }),
    waiting,
    ...(line === undefined ? {} : { line }),
    ...(atWork === undefined ? {} : { atWork }),
    ...(newJobs === undefined ? {} : { newJobs }),
    ...(cvImport === undefined ? {} : { cvImport }),
    old: before?.waiting !== undefined && !listed,
  };
}
