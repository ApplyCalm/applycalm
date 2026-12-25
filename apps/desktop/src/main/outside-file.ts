// What the app keeps for agents outside it: their key, and how each job they suggested ended. It
// stays beside the settings and outside the workspace, so no exported copy holds it.
import { createHmac, randomBytes, randomInt } from "node:crypto";
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { ProposedJob } from "@applycalm/core/other-applications";
import { writePrivateFile } from "@applycalm/core/private-file";
import { Option, Redacted, Schema } from "effect";
import { isMissing } from "./file-errors.ts";

export const OUTSIDE_FILE = "outside-agents.json";

const ProposalSchema = Schema.Struct({
  /** What the agent asks for it by. It leads to no other proposal and tells of no count. */
  proposal: Schema.Int,
  /** The names and the link as marks, which tell the same job again and name none. */
  names: Schema.String,
  link: Schema.optionalKey(Schema.String),
  /** The person's no, or the application their yes added. Neither where no answer came. */
  refused: Schema.optionalKey(Schema.Literal(true)),
  /** The person's yes, kept before the job is added. Alone it leaves open whether it was. */
  yes: Schema.optionalKey(Schema.Literal(true)),
  /** With its time, as a restored workspace can give the number to another application. */
  added: Schema.optionalKey(Schema.Struct({ application: Schema.Int, createdAt: Schema.String })),
});
export type KeptProposal = typeof ProposalSchema.Type;

const KeptSchema = Schema.Struct({
  key: Schema.String.check(Schema.isPattern(/^[\w-]{43}$/)),
  proposals: Schema.Array(ProposalSchema),
});

/** One key, and the jobs suggested with it. */
export interface OutsideKept {
  readonly key: Redacted.Redacted;
  readonly proposals: readonly KeptProposal[];
}

/** A new key that nothing was suggested with. */
export const newKept = (): OutsideKept => ({
  key: Redacted.make(randomBytes(32).toString("base64url")),
  proposals: [],
});

/** A number nobody can count or guess their way to. */
export const newProposal = (): number => randomInt(1, 2 ** 48);

const readKept = Schema.decodeUnknownOption(Schema.fromJsonString(KeptSchema));

/** What the app's `data` folder keeps, or undefined where no agent was let in yet. */
export async function keptIn(data: string): Promise<OutsideKept | undefined> {
  const file = join(data, OUTSIDE_FILE);
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
  const kept = readKept(text);
  // Said without the reason, which would quote the key into the log.
  if (Option.isNone(kept)) throw new Error(`${file} does not hold what ApplyCalm keeps there.`);
  return { ...kept.value, key: Redacted.make(kept.value.key) };
}

export async function keepIn(data: string, { key, ...rest }: OutsideKept): Promise<void> {
  const file = join(data, OUTSIDE_FILE);
  // Written beside its place first, so a crash never leaves half a key there.
  const next = `${file}.next`;
  const text = JSON.stringify({ key: Redacted.value(key), ...rest });
  await writePrivateFile(next, `${text}\n`, { flush: true });
  await rename(next, file);
}

/** Forgets the key and every job suggested with it. It needs no room on the disk. */
export const forgetIn = (data: string): Promise<void> =>
  rm(join(data, OUTSIDE_FILE), { force: true });

const plain = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();

/** The marks of `job` under `key`: the same for the same job, however its names are cased. */
export function marksOf(key: Redacted.Redacted, { company, role, link }: ProposedJob) {
  const mark = (...parts: readonly string[]) =>
    createHmac("sha256", Redacted.value(key)).update(JSON.stringify(parts)).digest("base64url");
  const names = mark("names", plain(company), plain(role));
  return link === undefined ? { names } : { names, link: mark("link", link) };
}
