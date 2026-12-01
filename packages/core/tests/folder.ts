// A fresh folder for each test, inside the repository and ignored by git (AGENTS.md, rule 1).
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect, type Layer } from "effect";

const runs = join(dirname(fileURLToPath(import.meta.url)), "runs");
mkdirSync(runs, { recursive: true });

/** Runs `body` with a new empty folder, and removes the folder after it. */
export async function inFolder(body: (folder: string) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(runs, "workspace-"));
  try {
    await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Opens the layer, runs the effect and closes the layer again, as one start of the app does. */
export const run = <A, E, R, LE>(layer: Layer.Layer<R, LE>, effect: Effect.Effect<A, E, R>) =>
  Effect.runPromise(effect.pipe(Effect.provide(layer)));

// node:sqlite gives rows with a null prototype. Copy them, so deepEqual compares values only.
export const plain = (rows: readonly object[]): object[] => rows.map((row) => ({ ...row }));
