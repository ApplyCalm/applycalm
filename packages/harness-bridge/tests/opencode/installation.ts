import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setInterval } from "node:timers/promises";

const LOOK_MS = 20;

/**
 * Resolves once `bin` holds the file `name`, or rejects after `timeout`. It looks for the file again
 * and again, as a watch of a folder on macOS may never tell of a file made as the watch starts.
 */
export async function waitForCue(bin: string, name: string, timeout: number) {
  const signal = AbortSignal.timeout(timeout);
  for await (const _ of setInterval(LOOK_MS, undefined, { signal }))
    if (existsSync(join(bin, name))) return;
}

export function plantOpenCode(bin: string) {
  mkdirSync(bin, { recursive: true });
  const replay = join(import.meta.dirname, "command.ts");
  const program = join(bin, "opencode");
  writeFileSync(
    program,
    `#!/bin/sh
ELECTRON_RUN_AS_NODE=1 exec ${JSON.stringify(process.execPath)} ${JSON.stringify(replay)} ${JSON.stringify(bin)} "$@"
`,
    { mode: 0o755 },
  );
  return program;
}
