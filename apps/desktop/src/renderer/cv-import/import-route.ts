// The import's addresses: its own, and one that names the application that waits for a CV.

/** The import opened from the page at `address`, which leads back to its application once saved. */
export function importFrom(address: string): string {
  const id = /^#workspace\/(\d{1,9})$/.exec(address)?.[1];
  return id === undefined ? "cv/import" : `cv/import/${id}`;
}

/** The application the import at `route` is for, or null when it is opened for itself. */
export function waitingIn(route: string): number | null {
  const id = /^cv\/import\/(\d{1,9})$/.exec(route)?.[1];
  return id === undefined || Number(id) === 0 ? null : Number(id);
}

/** Where a Save leads: back to the application that waited, to the first new CV, or My profile. */
export function savedTo(saved: {
  readonly cvs: readonly number[];
  readonly application?: number;
}): string {
  if (saved.application !== undefined) return `#workspace/${saved.application}`;
  const [first] = saved.cvs;
  return first === undefined ? "#profile" : `#cv/${first}/added`;
}
