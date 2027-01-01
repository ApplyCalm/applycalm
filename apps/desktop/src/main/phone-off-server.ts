// The end of the phones that came through ApplyCalm's own server, as the person turns that off.
import { type Guest, leavesTab } from "./phone-guest.ts";

/** Ends the connection of each of `guests` that came that way, and lets nothing it says happen from
 * now on. It hears first that its key for the server is worth nothing. */
export async function offServer(guests: Iterable<Guest>): Promise<void> {
  const there = [...guests].filter(({ beats, gone }) => beats !== undefined && !gone);
  for (const guest of there) leavesTab(guest);
  const told = there.map(async ({ end, welcome }) => {
    if (welcome !== undefined) await end.allow({ ...welcome, now: Date.now(), meet: null });
  });
  // It fails only for one that is gone already, which keeps its key until it is near again.
  await Promise.allSettled(told);
  for (const { end } of there) end.end();
}
