// How a command of the command line tool starts the app (ARCHITECTURE §9). Bun stands for the app,
// and the link names a script that notes what it got.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { plantProgram } from "../../../../../packages/harness-bridge/tests/program.ts";
import { AppNotOpened, openApp } from "../../../src/main/command/open-app.ts";
import { powershell } from "../../../src/main/windows-tools.ts";
import { tempFolder } from "../../temp-folder.ts";

const soon = { timeout: 60_000 };
const NOTES = `import { renameSync, writeFileSync } from "node:fs";
const names = Object.keys(process.env).filter((name) => /^APPLYCALM_(KEPT|OPENS)/.test(name));
writeFileSync(process.env.NOTE + ".new", JSON.stringify(names));
renameSync(process.env.NOTE + ".new", process.env.NOTE);
`;

const ASKED = `(await import("node:fs")).writeFileSync(process.env.NOTE + ".asked", "");`;

/** An app to open, and what its start says it got of the variables that this test and PowerShell name. */
function made(name: string) {
  const folder = tempFolder(name);
  const [link, note] = [join(folder, "app.ts"), join(folder, "note")];
  writeFileSync(link, NOTES);
  const env: NodeJS.ProcessEnv = { ...process.env, NOTE: note, APPLYCALM_KEPT: "yes" };
  const got = async () => {
    while (!existsSync(note)) await pause(20);
    const names: unknown = JSON.parse(readFileSync(note, "utf8"));
    return names;
  };
  return { folder, opening: { program: process.execPath, link, env }, got };
}

/** Names the folder of Windows in `env`, whose own name there may have other capitals. */
function rootAt(env: NodeJS.ProcessEnv, folder: string): void {
  for (const name of Object.keys(env)) if (name.toUpperCase() === "SYSTEMROOT") delete env[name];
  env["SYSTEMROOT"] = folder;
}

/** Windows' own PowerShell in `env` is a program that runs `script`. The others find it on the PATH. */
function plantPowerShell(folder: string, env: NodeJS.ProcessEnv, script: string): void {
  const file = join(folder, "powershell.ts");
  writeFileSync(file, `${script}\n`);
  if (process.platform === "win32") {
    rootAt(env, join(folder, "windows"));
    mkdirSync(dirname(powershell(env)), { recursive: true });
    plantProgram(file, powershell(env), []);
    return;
  }
  // Its name holds backslashes, and Bun on Linux opens no script of such a name.
  const program = join(folder, powershell(env));
  writeFileSync(program, `#!/bin/sh\nexec "${process.execPath}" "${file}"\n`);
  chmodSync(program, 0o755);
  env["PATH"] = [folder, env["PATH"] ?? ""].join(delimiter);
}

void test("the app gets the link and none of the words PowerShell was given", soon, async () => {
  const { opening, got } = made("open-app");
  await openApp(opening);
  assert.deepEqual(await got(), ["APPLYCALM_KEPT"]);
});

void test(
  "the app starts also where PowerShell is missing, refused or too slow",
  soon,
  async () => {
    const none = made("open-app-none");
    rootAt(none.opening.env, "C:\\None");
    await openApp(none.opening, "win32");
    assert.deepEqual(await none.got(), ["APPLYCALM_KEPT"]);
    for (const [name, script] of [
      ["refused", `${ASKED} process.exit(1);`],
      ["slow", `${ASKED} setTimeout(() => {}, 50_000);`],
    ] as const) {
      const { folder, opening, got } = made(`open-app-${name}`);
      plantPowerShell(folder, opening.env, script);
      await openApp(opening, "win32", 3000);
      assert.deepEqual(await got(), ["APPLYCALM_KEPT"], name);
      assert.ok(existsSync(join(folder, "note.asked")), "PowerShell was asked first");
    }
  },
);

void test("an app that cannot start is told of with the system's own reason", soon, async () => {
  for (const platform of ["win32", "linux"] as const) {
    const { folder, opening } = made("open-app-gone");
    rootAt(opening.env, "C:\\None");
    const gone = { ...opening, program: join(folder, "gone.exe") };
    await assert.rejects(
      openApp(gone, platform),
      (error) => error instanceof AppNotOpened && /ENOENT/u.test(error.message),
    );
  }
});
