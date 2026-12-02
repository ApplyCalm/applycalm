// The harness a CV import runs: the person's own Codex (ARCHITECTURE §3.4), or in a test build the
// fake harness the end-to-end tests name, so a test never starts a real model (ENGINEERING §2.2).
import { readFile } from "node:fs/promises";
import { codexHarness } from "@applycalm/harness-bridge/codex/harness";
import { type FakeCall, FakeCallSchema, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { Schema } from "effect";
import type { ConfirmedProvider } from "./cv-import-run.ts";

const parseCalls = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(FakeCallSchema)));

/**
 * The calls of the fake harness, from the file the end-to-end tests name, in a test build only.
 * A person's build ignores the variable, so no other program can swap their Codex for a fake.
 */
export async function fakeCalls(
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): Promise<readonly FakeCall[] | undefined> {
  const file = testBuild ? env["APPLYCALM_FAKE_HARNESS"] : undefined;
  if (file === undefined || file === "") return undefined;
  return parseCalls(await readFile(file, "utf8"));
}

/** The app's environment as Codex takes it: every variable that is set. */
export function codexEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).flatMap(([name, value]) => (value === undefined ? [] : [[name, value]])),
  );
}

/** The harness of each run: the fake when `calls` is given, otherwise the `codex` on the PATH. */
export function importHarness(
  calls: readonly FakeCall[] | undefined,
  env: Readonly<Record<string, string>>,
): (confirmed: ConfirmedProvider | undefined) => Harness<unknown> {
  return (confirmed) => {
    if (calls !== undefined) return fakeHarness(calls);
    const provider = confirmed === undefined ? {} : { confirmedProvider: confirmed };
    return codexHarness({ program: "codex", env, ...provider });
  };
}
