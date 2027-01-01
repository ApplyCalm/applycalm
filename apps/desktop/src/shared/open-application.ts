// Which application the window has open, by the page's address. The main process shows its tabs then,
// and counts the person's time in it.
/** The Workspace, and Your turn with the page of one address open beside its list. */
const OPEN = /^#(?:workspace|applications\/turn\/addresses)\/(\d{1,9})$/;

export function openApplication(hash: string): number | undefined {
  const id = OPEN.exec(hash)?.[1];
  return id === undefined ? undefined : Number(id);
}

export interface Opened {
  readonly application: number | undefined;
  /** Whether the page is beside the Workspace, as My profile is, so the person left no application. */
  readonly beside: boolean;
}

/**
 * What the page at `hash` has open, reached `inPage` or by a full load, which leaves nothing behind
 * it. Nothing for Settings reached in the page, as it lies over what was open before.
 */
export function openedAt(hash: string, inPage: boolean): Opened | undefined {
  if (inPage && (hash === "#settings" || hash.startsWith("#settings/"))) return undefined;
  const beside = inPage && !["", "#"].includes(hash) && !hash.startsWith("#workspace");
  return { application: openApplication(hash), beside };
}
