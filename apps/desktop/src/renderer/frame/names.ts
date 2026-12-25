// The names the person gave applications in the sidebar, as T3 Code's renamed threads. Only the
// sidebar and the search over it show them. The job's own role stays on every other page, but for a
// copy, whose name tells it from the application it was made from.
import type { ThreadState } from "../../shared/threads.ts";

interface Row {
  readonly id: string;
  readonly role: string | null;
}

/** `rows` with the person's own name in place of each role that has one. */
export function named<R extends Row>(
  rows: readonly R[],
  threads: readonly ThreadState[] = [],
): readonly R[] {
  const names = new Map(
    threads.flatMap(({ applicationId, name }) =>
      name === null ? [] : [[applicationId, name] as const],
    ),
  );
  // The same list comes back when nothing is renamed, so nothing drawn from it is drawn again.
  if (!rows.some(({ id }) => names.has(id))) return rows;
  return rows.map((row) => ({ ...row, role: names.get(row.id) ?? row.role }));
}

/** `rows` with the name of each copy in place of the role it shares with the others for its job. */
export const copiesNamed = <R extends Row & { readonly fork?: true }>(
  rows: readonly R[],
  threads: readonly ThreadState[],
): readonly R[] => {
  const copies = new Set(rows.flatMap(({ id, fork }) => (fork ? [id] : [])));
  return named(
    rows,
    threads.filter(({ applicationId }) => copies.has(applicationId)),
  );
};
