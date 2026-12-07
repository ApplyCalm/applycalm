// Waits on the made-up Codex commands the tests start, with no fixed wait (AGENTS.md, rule 18).
import { setImmediate } from "node:timers/promises";

/** Resolves once `done` answers true, checking again each time the event loop is free. */
export async function until(done: () => boolean): Promise<void> {
  while (!done()) await setImmediate();
}

export function isGone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return true;
    throw error;
  }
}
