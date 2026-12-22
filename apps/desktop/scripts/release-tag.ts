// Fails when a release's tag names another version than the app. Runs before a release builds.
import { readFileSync } from "node:fs";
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

if (import.meta.main) {
  const manifest = readFileSync(new URL("../package.json", import.meta.url), "utf8");
  checkTag(process.argv[2] ?? "", manifest);
}
