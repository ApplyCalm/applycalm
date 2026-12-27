// The person's ticks on Your turn's addresses. A tick keeps when the agent asked, which no other
// address of the application shares, so it never stands for one the person has not seen.
import type { WaitingJob } from "../frame/waiting-now.ts";

/** When the agent asked about the address, by the id of its application. */
export type AskedAt = ReadonlyMap<string, string>;

const holds = (times: AskedAt, { id, asked }: WaitingJob): boolean =>
  asked !== undefined && times.get(id) === asked.at;

/** The rows whose address the person ticked, in the order of the list. */
export const tickedIn = (rows: readonly WaitingJob[], ticks: AskedAt): readonly WaitingJob[] =>
  rows.filter((row) => holds(ticks, row));

/** Whether the person ticked an address of `row` that has changed since. */
export const changedSince = (row: WaitingJob, ticks: AskedAt): boolean =>
  ticks.has(row.id) && !holds(ticks, row);

/** `ticks` with the tick of `row` set, or taken back where it was. */
export function toggled(ticks: AskedAt, row: WaitingJob): AskedAt {
  const next = new Map(ticks);
  if (row.asked === undefined || holds(ticks, row)) next.delete(row.id);
  else next.set(row.id, row.asked.at);
  return next;
}

/** `ticks` without those of `rows`, which the person answered, whichever address they had ticked. */
export function unticked(ticks: AskedAt, rows: readonly WaitingJob[]): AskedAt {
  const next = new Map(ticks);
  for (const { id } of rows) next.delete(id);
  return next;
}

/** `rows` without those whose address is answered, which the next read of the list leaves out. */
export const untilRead = (rows: readonly WaitingJob[], answered: AskedAt): readonly WaitingJob[] =>
  rows.filter((row) => !holds(answered, row));
