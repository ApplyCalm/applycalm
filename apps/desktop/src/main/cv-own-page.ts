// Reading a page about the person for their CV, on their press alone (ARCHITECTURE §7, step 1). The
// app reads the page on show and presses nothing in it, so no agent has a browser while a CV is
// built, and what is behind a "Show all" takes the person's own press.
import { asksPassword } from "@applycalm/browser-engine/asks-password";
import { keptOff } from "@applycalm/browser-engine/guard/managed";
import { listedPage } from "@applycalm/browser-engine/listed-page";
import { ownPageRefused, personIn } from "@applycalm/browser-engine/private-page";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { PartRead, ReadPart } from "../shared/cv-build.ts";
import type { RunAgent } from "./run-agent.ts";
import { stillShown } from "./stand-in.ts";

type Refused = Extract<PartRead, { readonly kind: "refused" }>["why"];

/** What a page about the person said as it was read. */
export interface OwnPageRead {
  readonly address: string;
  readonly title: string;
  readonly text: string;
  readonly cut: boolean;
}

/** The page on show as the person presses Read this page. */
export interface OwnPage {
  readonly address: string;
  readonly title: string;
  /** Whether a turn of an application's agent works in it now. */
  readonly agentAtWork: boolean;
  /** Whether it asks for a password now. */
  readonly asksSignIn: () => Promise<boolean>;
  readonly read: () => Promise<OwnPageRead | { readonly refused: "signIn" | "unreadable" }>;
}

/**
 * The words of the page's main part, with no address of a link. A page that goes meanwhile fails
 * the read, which the person can press for again, and `failed` hears of it.
 */
export async function readOwn(
  reader: Pick<PageReader, "aside">,
  failed: (error: unknown) => void,
): ReturnType<OwnPage["read"]> {
  try {
    const read = await reader.aside(async (tab, { address, title, tree }) => {
      if (await asksPassword(tab)) return { refused: "signIn" } as const;
      const { text, cut } = listedPage({ address, tree }, new Map());
      if (text.trim() === "") return { refused: "unreadable" } as const;
      return { address, title, text, cut };
    });
    return "value" in read ? read.value : { refused: "unreadable" };
  } catch (error) {
    failed(error);
    return { refused: "unreadable" };
  }
}

const isWeb = (address: string) =>
  URL.canParse(address) && /^https?:$/.test(new URL(address).protocol);

/**
 * Whose page `address` is, as far as it says: its origin and the person it names, or the whole address
 * where it names none, so a yes to one page is none to another person's.
 */
export const whose = (address: string): string => {
  const person = personIn(address);
  return person === undefined ? new URL(address).href : `${new URL(address).origin} ${person}`;
};

interface Asks {
  readonly page: () => OwnPage | undefined;
  readonly agent: () => RunAgent;
  /** Whether the person said yes to that page's site and person for this CV. */
  readonly agreed: (whose: string) => boolean;
}

const refused = (why: Refused) => ({ kind: "refused", why }) as const;

/** Reads the page on show, once nothing speaks against it and the person said that it is theirs. */
export async function readsOwn(
  { page: onShow, agent, agreed }: Asks,
  { agreed: yes }: ReadPart,
): Promise<Exclude<PartRead, { readonly kind: "read" }> | { kind: "read"; page: OwnPageRead }> {
  const page = onShow();
  if (page === undefined || !isWeb(page.address)) return refused("noPage");
  if (page.agentAtWork) return refused("agentAtWork");
  if (keptOff(page.address)) return refused("keptOff");
  if (ownPageRefused(page.address))
    return refused((await page.asksSignIn()) ? "signIn" : "private");
  // The card names one page and one AI. The person may have gone on since it came.
  const says = yes?.address === page.address;
  if (says && !stillShown(agent(), yes.to)) return refused("agentChanged");
  if (!says && !agreed(whose(page.address))) {
    if (await page.asksSignIn()) return refused("signIn");
    const { title, address } = page;
    return { kind: "ask", site: new URL(address).host, title, address };
  }
  const read = await page.read();
  if ("refused" in read) return refused(read.refused);
  // The page can move on by itself while it is read, to one the person said no yes for.
  if (!isWeb(read.address)) return refused("unreadable");
  if (ownPageRefused(read.address) || whose(read.address) !== whose(page.address))
    return refused("unreadable");
  return { kind: "read", page: read };
}
