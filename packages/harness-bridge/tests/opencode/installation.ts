import { once } from "node:events";
import { existsSync, mkdirSync, watch, writeFileSync } from "node:fs";
import { join } from "node:path";

export async function waitForCue(bin: string, name: string, timeout: number) {
  const changes = watch(bin);
  const signal = AbortSignal.timeout(timeout);
  try {
    while (!existsSync(join(bin, name))) await once(changes, "change", { signal });
  } finally {
    changes.close();
  }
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
