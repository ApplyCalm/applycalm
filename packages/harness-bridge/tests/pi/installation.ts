import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { plantProgram } from "../program.ts";

export function plantPi(bin: string) {
  mkdirSync(bin, { recursive: true });
  const replay = join(import.meta.dirname, "replay.ts");
  const program = join(bin, "pi");
  if (process.platform === "win32") return plantProgram(replay, `${program}.exe`, ["catalog"]);
  symlinkSync(process.execPath, program + ".node");
  symlinkSync(replay, program + ".ts");
  writeFileSync(
    program,
    `#!/bin/sh
ELECTRON_RUN_AS_NODE=1 exec "$0.node" "$0.ts" catalog "$@"
`,
    { mode: 0o755 },
  );
  return program;
}
