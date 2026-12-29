// The app that started itself again on a test's data folder: the test is not its parent, so it is
// known by the lock Chromium keeps in that folder, and ended by it.
import { readlinkSync } from "node:fs";
import { join } from "node:path";
import { until } from "./until.ts";

/** The process that has the app's lock on `userData`, as Chromium names it in the lock's link, if any. */
function lockedBy(userData: string): number | undefined {
  try {
    return Number(readlinkSync(join(userData, "SingletonLock")).split("-").at(-1));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** Ends the app that started itself again, by the lock on the test's own folder. */
export async function endAgain(userData: string): Promise<void> {
  const id = lockedBy(userData);
  if (id === undefined) return;
  process.kill(id, "SIGTERM");
  await until("end of the app", () => (lockedBy(userData) === undefined ? true : undefined));
}
