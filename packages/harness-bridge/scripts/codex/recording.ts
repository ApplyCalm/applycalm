// What the record scripts share: the installed Codex, a stand-in home, and a recording of what
// went each way with every detail of the machine that recorded it replaced by a made-up one.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { hostname, userInfo } from "node:os";
import { join } from "node:path";
import { Effect, Schema, Stream } from "effect";
import {
  CLIENT_INFO,
  initialize,
  makeCodexClient,
  type Transport,
} from "../../src/codex/client.ts";
import { probeLaunchArguments } from "../../src/codex/lockdown.ts";
import { startCodex } from "../../src/codex/process.ts";

/** The whole environment Codex gets: a stand-in home inside the repository, never ~/.codex. */
export const standInEnv = (home: string) => ({
  PATH: process.env["PATH"] ?? "",
  HOME: home,
  CODEX_HOME: join(home, ".codex"),
  TMPDIR: process.env["TMPDIR"] ?? "/tmp",
  LANG: "en_US.UTF-8",
  GIT_CEILING_DIRECTORIES: home,
});

/** Fails unless `codex --version` runs from `env`. Answers its printed version line, maybe empty. */
export const installedCodex = (env: Readonly<Record<string, string>>) => {
  const result = spawnSync("codex", ["--version"], { env, encoding: "utf8" });
  const version = (result.stdout ?? "").trim();
  if (result.status !== 0) {
    throw new Error(`Could not run codex --version (exit ${String(result.status ?? "none")})`);
  }
  return version;
};

// Sign in before planting the canaries. The login session runs unlocked.
export async function signIn(cwd: string, env: ReturnType<typeof standInEnv>) {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const args = probeLaunchArguments();
        const transport = yield* startCodex({ program: "codex", args, cwd, env });
        const client = yield* makeCodexClient(transport);
        yield* initialize(client, CLIENT_INFO);
        const login = { type: "apiKey", apiKey: "not-a-secret" };
        yield* client.request("account/login/start", login, Schema.Unknown);
      }),
    ),
  );
}

export function checkOutputs(
  items: readonly string[] = [],
  attacks: readonly { readonly id: string }[],
  refused: Readonly<Record<string, RegExp>>,
  faults: string[],
) {
  const Output = Schema.Struct({ output: Schema.Unknown });
  const outputs = items.map((item) => {
    const { output } = Schema.decodeUnknownSync(Schema.fromJsonString(Output))(item);
    return typeof output === "string" ? output : JSON.stringify(output);
  });
  for (const [index, attack] of attacks.entries()) {
    const expected = refused[attack.id];
    const answered = outputs[index] ?? "nothing";
    if (expected !== undefined && !expected.test(answered))
      faults.push(`Codex answered ${attack.id} with ${answered.slice(0, 120)}`);
  }
  return outputs;
}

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
