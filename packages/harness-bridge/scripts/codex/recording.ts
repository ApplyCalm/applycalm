// What the record scripts share: the installed Codex, a stand-in home, and a recording of what
// went each way with every detail of the machine that recorded it replaced by a made-up one.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { hostname, userInfo } from "node:os";
import { join } from "node:path";
import { Effect, Stream } from "effect";
import type { Transport } from "../../src/codex/client.ts";

/** The whole environment Codex gets: a stand-in home inside the repository, never ~/.codex. */
export const standInEnv = (home: string) => ({
  PATH: process.env["PATH"] ?? "",
  HOME: home,
  CODEX_HOME: join(home, ".codex"),
  TMPDIR: process.env["TMPDIR"] ?? "/tmp",
  LANG: "en_US.UTF-8",
  GIT_CEILING_DIRECTORIES: home,
});

/** Fails unless `codex --version` runs from `env`. Answers its printed version line. */
export const installedCodex = (env: Readonly<Record<string, string>>) => {
  const result = spawnSync("codex", ["--version"], { env, encoding: "utf8" });
  const version = (result.stdout ?? "").trim();
  if (result.status !== 0 || version === "") {
    throw new Error(`Could not run codex --version (exit ${String(result.status ?? "none")})`);
  }
  return version;
};

type From = "applycalm" | "codex";

/** Notes every line on a transport, and writes them as a session the tests replay. */
export const makeRecorder = () => {
  const lines: { from: From; line: string }[] = [];
  const note = (from: From, line: string) => Effect.sync(() => lines.push({ from, line }));
  const watch = (transport: Transport): Transport => ({
    send: (line) => Effect.andThen(note("applycalm", line), transport.send(line)),
    lines: Stream.tap(transport.lines, (line) => note("codex", line)),
  });
  /** Writes `file`, with each real value replaced by its stand-in, in the order given. */
  const write = (file: string, replacements: readonly (readonly [string, string])[]) => {
    const recording = lines.map(({ from, line }) => {
      const plain = replacements.reduce(
        (text, [real, standIn]) => text.split(real).join(standIn),
        line,
      );
      const message: unknown = JSON.parse(plain);
      return JSON.stringify({ from, message });
    });
    const who = userInfo().username.toLowerCase();
    if (recording.some((line) => line.toLowerCase().includes(who)))
      throw new Error("The recording still names the account that made it. Nothing was written.");
    writeFileSync(file, `${recording.join("\n")}\n`);
    console.log(`Recorded ${recording.length} messages in ${file}`);
  };
  return { watch, write };
};

/** The machine's name and Codex's id for the home: both say who recorded a session. */
export const machineDetails = (home: string): [string, string][] => [
  [hostname(), "stand-in-machine"],
  [
    readFileSync(join(home, ".codex", "installation_id"), "utf8").trim(),
    "00000000-0000-4000-8000-000000000000",
  ],
];
