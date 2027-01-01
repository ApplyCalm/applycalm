import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  dropOpened,
  endTree,
  openApart,
  powershell,
  shimProgram,
} from "../../src/main/windows-tools.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-windows-tools-"));
after(() => rmSync(root, { recursive: true, force: true }));

void test("PowerShell starts by its full path, so no program of that name on the PATH runs", () => {
  const path = "WindowsPowerShell\\v1.0\\powershell.exe";
  assert.equal(powershell({ SystemRoot: "D:\\Windows" }), `D:\\Windows\\System32\\${path}`);
  assert.equal(powershell({}), `C:\\Windows\\System32\\${path}`);
  assert.equal(powershell({ SYSTEMROOT: "Windows" }), `C:\\Windows\\System32\\${path}`);
});

void test("the end of a script also names every program it started", () => {
  assert.deepEqual(endTree({ SYSTEMROOT: "D:\\Windows" }, 4321), {
    command: "D:\\Windows\\System32\\taskkill.exe",
    args: ["/pid", "4321", "/t", "/f"],
  });
});

void test("a program opened apart gets its words as variables, so PowerShell runs none of them", () => {
  const program = "C:\\Users\\o'neil\\ApplyCalm.exe";
  const word = "applycalm-job://new?address=https%3A%2F%2Fexample.com%2F'$(more)";
  const opens = openApart({ SystemRoot: "D:\\Windows", KEPT: "yes" }, program, word);
  assert.equal(opens.command, powershell({ SystemRoot: "D:\\Windows" }));
  const words = opens.args.join(" ");
  assert.ok(!words.includes("neil") && !words.includes("more"), words);
  const given = { SystemRoot: "D:\\Windows", KEPT: "yes" };
  const named = { APPLYCALM_OPENS: program, APPLYCALM_OPENS_WITH: word };
  assert.deepEqual(opens.env, { ...given, ...named });
  // Neither goes on to what the program starts, as an AI tool.
  const started = { ...opens.env };
  dropOpened(started);
  assert.deepEqual(started, given);
});

void test("a program is opened apart with no word that Windows would cut in two", () => {
  for (const word of ["two words", 'a"quote', "a\ttab"])
    assert.throws(() => openApart({}, "C:\\ApplyCalm.exe", word), /space or a quote/u);
});

const SHIM = [
  "@ECHO off",
  "GOTO start",
  ":find_dp0",
  "SET dp0=%~dp0",
  "EXIT /b",
  ":start",
  "SETLOCAL",
  "CALL :find_dp0",
];

/** Writes npm's command file for a program at `target`, whose last line is `run`. */
function plantShim(name: string, run: string): string {
  const folder = join(root, name);
  mkdirSync(join(folder, "node_modules"), { recursive: true });
  writeFileSync(join(folder, "node_modules", "madeup.exe"), "");
  const shim = join(folder, "madeup.cmd");
  writeFileSync(shim, [...SHIM, run, ""].join("\r\n"));
  return shim;
}

void test("a command file that does anything else gives no program", () => {
  assert.equal(
    shimProgram(plantShim("more", '"%dp0%\\node_modules\\madeup.exe" --all %*')),
    undefined,
  );
  assert.equal(shimProgram(join(root, "none", "madeup.cmd")), undefined);
});

// A tool can be hundreds of megabytes, and reading it would freeze the window.
void test("only a command file is read, never a program", () => {
  const shim = plantShim("program", '"%dp0%\\node_modules\\madeup.exe"   %*');
  const program = join(root, "program", "madeup.exe");
  renameSync(shim, program);
  assert.equal(shimProgram(program), undefined);
});

void test("a command file the system refuses to open gives no program", () => {
  const shim = plantShim("refused", '"%dp0%\\node_modules\\madeup.exe"   %*');
  assert.equal(shimProgram(shim), join(root, "refused", "node_modules", "madeup.exe"));
  chmodSync(shim, 0o000);
  let opens = true;
  try {
    readFileSync(shim);
  } catch {
    opens = false;
  }
  // Windows and an administrator open it all the same.
  if (!opens) assert.equal(shimProgram(shim), undefined);
});
