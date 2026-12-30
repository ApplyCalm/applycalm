// Reads the repository's playbooks into the list a build keeps beside its main process, as
// `playbooks.json`, which the main process reads (ATS_PLAYBOOKS §2). Bun reads each playbook's
// YAML front matter here, at build time, since shipped code never calls Bun (AGENTS.md, rule 27).
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Playbook,
  PlaybookFront,
  ShippedPlaybooks,
} from "@applycalm/harness-bridge/playbooks";
import { Schema } from "effect";

const PLAYBOOKS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "playbooks");
const FENCE = "---\n";
const readFront = Schema.decodeUnknownSync(PlaybookFront);

/** The playbook Markdown file `file` holds: its front matter's facts, and its text as guidance. */
export function readPlaybook(text: string, file: string): Playbook {
  // A checkout on Windows can turn each line's end into \r\n.
  const markdown = text.replaceAll("\r\n", "\n");
  const end = markdown.indexOf(`\n${FENCE}`, FENCE.length - 1);
  if (!markdown.startsWith(FENCE) || end === -1)
    throw new Error(`${file} has no front matter between two lines of ---`);
  try {
    const front = readFront(Bun.YAML.parse(markdown.slice(FENCE.length, end + 1)));
    const sha256 = createHash("sha256").update(markdown).digest("hex");
    return { ...front, guidance: markdown.slice(end + 1 + FENCE.length).trim(), sha256 };
  } catch (error) {
    throw new Error(`${file} is not a playbook ApplyCalm can ship`, { cause: error });
  }
}

/** Every playbook in `folder`, by file name. */
export function readPlaybooks(folder = PLAYBOOKS): Playbook[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith(".md"))
    .toSorted()
    .map((name) => readPlaybook(readFileSync(join(folder, name), "utf8"), name));
}

/** Writes the playbooks in `folder` into `outdir`'s `playbooks.json`. */
export function writePlaybooks(outdir: string, folder = PLAYBOOKS): void {
  mkdirSync(outdir, { recursive: true });
  const shipped = Schema.encodeSync(ShippedPlaybooks)(readPlaybooks(folder));
  writeFileSync(join(outdir, "playbooks.json"), JSON.stringify(shipped));
}
