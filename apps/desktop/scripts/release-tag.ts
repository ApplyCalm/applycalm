// Fails a release's tag before any job that holds a secret runs: when it names another version
// than the app, when its commit is not on main, or when no lockdown probe is recorded for it.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";

const readVersion = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ version: Schema.String })),
);

/** `tag` must be v and the version, so the release, its files and the app all say the same. */
export function checkTag(tag: string, manifest: string): void {
  const { version } = readVersion(manifest);
  if (tag !== `v${version}`)
    throw new Error(`The tag is ${tag}, and apps/desktop/package.json says ${version}.`);
}

/** This process's variables without git's own, which name another repository inside a git hook. */
export const outsideHook = (): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));

/** `commit` must be on main, where every change passed the checks and the owner's rules. */
export function checkOnMain(commit: string, repository: string): void {
  const args = ["merge-base", "--is-ancestor", commit, "origin/main"];
  const { status, stderr } = spawnSync("git", args, {
    cwd: repository,
    env: outsideHook(),
    encoding: "utf8",
  });
  if (status === 0) return;
  if (status === 1) throw new Error(`The tag's commit ${commit} is not on main.`);
  throw new Error(`Git could not compare ${commit} with origin/main: ${stderr}`);
}

/** `guide` must record a lockdown probe for `tag` (ARCHITECTURE §3.3), and none that failed. */
export function checkProbe(tag: string, guide: string): void {
  const rows = guide
    .split("\n")
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .filter((cells) => tag !== "" && cells[1] === tag);
  if (rows.length === 0)
    throw new Error(`docs/RELEASING.md records no lockdown probe for ${tag || "an empty tag"}.`);
  for (const [, , , tool, result] of rows)
    if (result !== "Passed")
      throw new Error(`The lockdown probe of ${String(tool)} says ${String(result)} for ${tag}.`);
}

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

if (import.meta.main) {
  const tag = process.argv[2] ?? "";
  checkTag(tag, read("../package.json"));
  checkOnMain("HEAD", fileURLToPath(new URL("../../..", import.meta.url)));
  checkProbe(tag, read("../../../docs/RELEASING.md"));
}
