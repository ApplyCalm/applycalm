// Which application the window has open, by the page's address. The main process shows its tabs then,
// and counts the person's time in it.
/** The Workspace, and Your turn with the page of one address open beside its list. */
const OPEN = /^#(?:workspace|applications\/turn\/addresses)\/(\d{1,9})$/;

export function openApplication(hash: string): number | undefined {
  const id = OPEN.exec(hash)?.[1];
  return id === undefined ? undefined : Number(id);
}
