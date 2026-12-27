// Reading the page the person has open for its jobs, on their press alone (ARCHITECTURE §6.6). The
// app reads it, so no agent has a browser while it looks for jobs.
import { asksPassword } from "@applycalm/browser-engine/asks-password";
import { linksOf } from "@applycalm/browser-engine/links";
import { type ListedPage, listedPage } from "@applycalm/browser-engine/listed-page";
import { isPrivatePage } from "@applycalm/browser-engine/private-page";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { jobAddresses } from "@applycalm/core/job-address";
import type { LookRefused } from "../shared/find-jobs.ts";
import type { ListAhead } from "./find-more.ts";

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
  /** Whether it asks for a password now. */
  readonly asksSignIn: () => Promise<boolean>;
  /** Reads it without the rows of the jobs the search `had`, by their addresses. */
  readonly read: (had: ReadonlySet<string>) => Promise<PageRead>;
  /** Keeps the page beside the list, so no application's turn takes its tab. */
  readonly stays: () => Promise<void>;
  /** Follows the list the page showed at `address` as it goes on, until `stop` aborts. */
  readonly follow: (address: string, stop: AbortSignal) => ListAhead;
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
  return isPrivatePage(address) ? "private" : undefined;
}

/** Whether two addresses are of one page. A site may note the job looked at in the rest of it. */
export const onePage = (address: string, other: string): boolean => {
  const [one, two] = [new URL(address), new URL(other)];
  return one.host === two.host && one.pathname === two.pathname;
};
