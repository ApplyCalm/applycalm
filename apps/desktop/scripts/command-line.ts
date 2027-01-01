// Writes the script that starts the packed app for one command of the command line tool
// (ARCHITECTURE §9). It goes into the app's resources, and the person adds it to their own path.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MARK, TOOL } from "../src/main/command/words.ts";
import type { BuildTarget, Installer } from "./build-target.ts";

/** Where the program is, seen from the script's folder. */
const PROGRAMS = { mac: "../../MacOS/ApplyCalm", linux: "../../applycalm" } as const;

// Whoever links to the script from a folder of their path still starts the app beside the script.
const shell = (program: string) => `#!/bin/sh
self=$(readlink -f -- "$0") || exit 4
exec "$(dirname -- "$self")/${program}" ${MARK.join(" ")} "$@"
`;

// The command prompt reads the words of a `.cmd` once more, also for PowerShell, so an `&` in them
// can end the command. A link and a text go on standard input there (DEVELOPERS.md).
const batch = ["@echo off", `"%~dp0..\\..\\ApplyCalm.exe" ${MARK.join(" ")} %*`, ""].join("\r\n");

/** The system a plain app folder is for, which is this computer's. */
const here = (): Installer => {
  if (process.platform === "win32") return "windows";
  return process.platform === "darwin" ? "mac" : "linux";
};

export function writeCommand(
  folder: string,
  { installer = here() }: Pick<BuildTarget, "installer">,
) {
  mkdirSync(folder, { recursive: true });
  if (installer === "windows") writeFileSync(join(folder, `${TOOL}.cmd`), batch);
  else writeFileSync(join(folder, TOOL), shell(PROGRAMS[installer]), { mode: 0o755 });
}
