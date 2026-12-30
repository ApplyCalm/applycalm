// Which site a frame counts as for layer 6 (ARCHITECTURE §4.5), and what the agent hears of a field
// in a frame of a site the person has not confirmed. A change here is the owner's to read line by
// line (AGENTS.md, rule 28).
import type { ElementHandle, Frame } from "playwright-core";
import type { ActResult } from "./act.ts";
import { onConfirmedSite, siteOf } from "./guard/site.ts";

const BLANK = /^about:(?:blank|srcdoc)(?:[?#]|$)/;

/** Whether its page may read into the frame `node`, which gives nothing of one of another site. */
const readsInto = (node: unknown): boolean =>
  typeof node === "object" &&
  node !== null &&
  "contentDocument" in node &&
  node.contentDocument !== null;

/**
 * The address whose site `frame` is on. A blank frame its page writes itself, which that page may
 * read into, is part of that page. One no page may read into, as in a sandbox, keeps its own. The
 * page's own script answers, and one that lies says only that the frame is as much its site as it is.
 */
export async function addressOf(frame: Frame): Promise<string> {
  const parent = frame.parentFrame();
  if (parent === null || !BLANK.test(frame.url())) return frame.url();
  const element = await frame.frameElement();
  try {
    return (await element.evaluate(readsInto)) ? await addressOf(parent) : frame.url();
  } finally {
    await element.dispose();
  }
}

/** An element, the frame that holds it, and the address whose site it is on. */
export interface FrameAt {
  readonly element: ElementHandle;
  readonly frame: Frame;
  readonly address: string;
}

/** The addresses of `frame` and of each one around it, but the page's own, which is no frame. */
export function framesAround(frame: Frame): readonly string[] {
  const parent = frame.parentFrame();
  return parent === null ? [] : [frame.url(), ...framesAround(parent)];
}

/**
 * The act is the person's, for `reason`. A field refused in a frame at `address` says when the page
 * holding the frame is on a confirmed site, so the person can be asked about that frame alone.
 */
export function handedOver(
  reason: "button_needs_human" | "site_not_confirmed",
  { frame, address }: { readonly frame: Frame; readonly address: string },
  confirmedSites: readonly string[],
): ActResult {
  const framed = reason === "site_not_confirmed" && frame.parentFrame() !== null;
  if (!framed || !onConfirmedSite(frame.page().url(), confirmedSites)) return { handoff: reason };
  const asks = siteOf(address) === undefined ? {} : { frame: address };
  return { handoff: reason, pageConfirmed: true, ...asks };
}
