// Reading the page the person has open for its jobs, on their press alone (ARCHITECTURE §6.6). The
// app reads it, so no agent has a browser while it looks for jobs.
import { asksPassword } from "@applycalm/browser-engine/asks-password";
import { keptOff } from "@applycalm/browser-engine/guard/managed";
import { linksOf } from "@applycalm/browser-engine/links";
import { type ListedPage, listedPage } from "@applycalm/browser-engine/listed-page";
import { isPrivatePage } from "@applycalm/browser-engine/private-page";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { jobAddresses } from "@applycalm/core/job-address";
import type { LookRefused } from "../shared/find-jobs.ts";
import type { Tells } from "./find-hold.ts";
import type { ListAhead } from "./find-more.ts";
import type { Watch } from "./find-watch.ts";

/**
 * Runs `read`, whose errors `failed` hears of unless the page began to move to another document, or
 * closed, meanwhile. The page did that, as a list does whose sign-in ran out. A move that led nowhere,
 * as a download, keeps an error quiet too.
 */
export async function unlessMoved<T>(
  { moves, gone }: Pick<Tells, "moves" | "gone">,
  failed: (error: unknown) => void,
  read: (hears: (error: unknown) => void) => Promise<T>,
): Promise<T> {
  let moved = false;
  const ends = moves(({ sameDocument }) => {
    moved ||= !sameDocument;
  });
  try {
    return await read((error) => {
      if (!moved && !gone()) failed(error);
    });
  } finally {
    // A tab that closed takes its listeners along, and throws on a call.
    if (!gone()) ends();
  }
}

/** Whether the page asks for a password. One that can't be read says so once it is to be read. */
export async function asksToSignIn(
  reader: Pick<PageReader, "aside">,
  failed: (error: unknown) => void,
): Promise<boolean> {
  try {
    const asked = await reader.aside(asksPassword);
    return "value" in asked && asked.value;
  } catch (error) {
    failed(error);
    return false;
  }
}

/** What a page with a list showed as it was read. */
export interface ListRead {
  readonly address: string;
  readonly title: string;
  readonly page: ListedPage;
}
export type PageRead =
  | ListRead
  /** `signIn`: the page asks for a password. `unreadable`: it gave nothing, or moved meanwhile. */
  | { readonly refused: "signIn" | "unreadable" };

/** The page of a list in the tab it stays in. */
export interface Held {
  /** Follows the list the page showed at `address` as it goes on. */
  readonly follow: (address: string) => ListAhead;
}

/** The page on show as the person presses Find jobs here. */
export interface OpenPage {
  readonly address: string;
  readonly title: string;
  /** The browser profile it is open in. */
  readonly profile: string;
  /** Whether a turn of an application's agent works in it now. */
  readonly agentAtWork: boolean;
  /** Its tab, which stays the same as the page in it changes. */
  readonly tab: object;
  /** The id of the page in that tab. */
  readonly tabId: number;
  /** Whether it asks for a password now. */
  readonly asksSignIn: () => Promise<boolean>;
  /** Reads it without the rows of the jobs the search `had`, by their addresses. */
  readonly read: (had: ReadonlySet<string>) => Promise<PageRead>;
  /** Watches for the person's presses in it from now on, until that hold ends. */
  readonly watches: () => Watch;
  /**
   * Keeps the page beside the list, so no application's turn takes its tab, unless it is gone. The
   * hold of `watches` goes with it.
   */
  readonly stays: (watch: Watch) => Promise<Held | undefined>;
}

/**
 * What the page shows now, without the rows of the jobs the search `had`. find-more.ts shows more of
 * a list between one read and the next. A page or a frame that goes meanwhile fails the read, which
 * the person can press for again, and `failed` hears of it.
 */
export async function readList(
  reader: Pick<PageReader, "aside">,
  had: ReadonlySet<string>,
  failed: (error: unknown) => void,
): Promise<PageRead> {
  try {
    const read = await reader.aside(async (tab, { address, title, tree }) => {
      if (await asksPassword(tab)) return { refused: "signIn" } as const;
      const links = await linksOf(tab, tree);
      if (links === undefined) return { refused: "unreadable" } as const;
      return { address, title, page: listedPage({ address, tree }, jobAddresses(links), had) };
    });
    return "value" in read ? read.value : { refused: "unreadable" };
  } catch (error) {
    failed(error);
    return { refused: "unreadable" };
  }
}

/** Why the page at `address` is not read, if it is not. */
export function refusalOf(address: string): LookRefused | undefined {
  if (!URL.canParse(address) || !/^https?:$/.test(new URL(address).protocol)) return "noPage";
  if (keptOff(address)) return "keptOff";
  return isPrivatePage(address) ? "private" : undefined;
}
