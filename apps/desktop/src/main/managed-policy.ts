// The file by which an organisation, such as a university's career service, sets up the ApplyCalm of
// the people it serves (ARCHITECTURE §4.4, docs/MANAGED_POLICY.md). Read once, as the app starts.
import { lstat, readFile } from "node:fs/promises";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { Schema } from "effect";

export interface ManagedPolicy {
  readonly organization: string;
  /** Where the person gets help from it. */
  readonly supportUrl: string | undefined;
  /** The hosts the agent stays off, each with every host under it. */
  readonly sites: readonly string[];
  /** The playbooks it reviewed, each by its file's hash. Undefined leaves the agent all of them. */
  readonly playbooks: readonly { readonly id: string; readonly sha256: string }[] | undefined;
}

/**
 * The start stopped because the organisation's file is there and can't be used. Going on would let
 * the agent onto sites the file may name.
 */
export class PolicyUnread extends Error {
  readonly file: string;
  constructor(file: string, cause: unknown) {
    super(`The organisation's settings file can't be used: ${file}`, { cause });
    this.name = "PolicyUnread";
    this.file = file;
  }
}

/**
 * Where the file is: a folder only an administrator writes to. On Windows the path is fixed, as in
 * T3 Code, since a person can point %ProgramFiles% elsewhere and write to ProgramData.
 */
export function policyPath(platform: NodeJS.Platform): string {
  if (platform === "darwin") return "/Library/Application Support/ApplyCalm/policy.json";
  if (platform === "win32") return String.raw`C:\Program Files\ApplyCalm\policy.json`;
  return "/etc/applycalm/policy.json";
}

/** The host `site` names, as a page's address spells it, or undefined when it names none. */
function hostOf(site: string): string | undefined {
  if (!/^[^\s/:@?#\\%*]+$/u.test(site)) return undefined;
  const host = URL.parse(`https://${site}`)?.hostname.replace(/\.$/, "");
  const labels = host?.split(".") ?? [];
  // One label, such as "com", would keep the agent off every site under it.
  return labels.length > 1 && labels.every((label) => label !== "") ? host : undefined;
}

const isHttps = (link: string): boolean => URL.parse(link)?.protocol === "https:";

/** A playbook the organisation reviewed: its id, and the hash of the file as it read it. */
const ReviewedSchema = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(/^[a-z0-9-]{1,60}$/)),
  sha256: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/i)),
});

const PolicyFileSchema = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  organization: Schema.String.check(
    Schema.makeFilter((name: string) => name.trim() !== "" && name.trim().length <= 120),
  ),
  supportUrl: Schema.optionalKey(
    Schema.String.check(Schema.makeFilter((link: string) => link.length <= 2048 && isHttps(link))),
  ),
  limits: Schema.optionalKey(
    Schema.Struct({
      sites: Schema.optionalKey(
        Schema.Array(
          Schema.String.check(Schema.makeFilter((site: string) => hostOf(site) !== undefined)),
        ).check(Schema.isMaxLength(1000)),
      ),
      playbooks: Schema.optionalKey(Schema.Array(ReviewedSchema).check(Schema.isMaxLength(1000))),
    }),
  ),
});
// A name this version doesn't know may be a limit it wouldn't keep, so it refuses the whole file.
const parseFile = Schema.decodeUnknownSync(PolicyFileSchema, { onExcessProperty: "error" });

const isMissing = (cause: unknown): boolean =>
  cause instanceof Error && "code" in cause && cause.code === "ENOENT";

/** Whether nothing is at `file`. A link whose own file is gone is there, and can't be read. */
async function hasNothing(file: string): Promise<boolean> {
  try {
    await lstat(file);
    return false;
  } catch (cause) {
    if (isMissing(cause)) return true;
    throw cause;
  }
}

/** The policy in `file`, or undefined when there is none. Throws PolicyUnread on any other file. */
export async function readPolicy(file: string): Promise<ManagedPolicy | undefined> {
  try {
    if (await hasNothing(file)) return undefined;
    const bytes = await readFile(file);
    // Windows editors save a mark at the start of the file, which the decoder leaves out.
    const words = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const { organization, supportUrl, limits } = parseFile(JSON.parse(words));
    const sites = (limits?.sites ?? []).flatMap((site) => hostOf(site) ?? []);
    return {
      organization: organization.trim(),
      supportUrl,
      sites: [...new Set(sites)].toSorted(),
      playbooks: limits?.playbooks?.map(({ id, sha256 }) => ({ id, sha256: sha256.toLowerCase() })),
    };
  } catch (cause) {
    throw new PolicyUnread(file, cause);
  }
}

/** Reads the policy in `file` and keeps the agent off its sites from here on. */
export async function keepToPolicy(file: string | undefined): Promise<ManagedPolicy | undefined> {
  const policy = file === undefined ? undefined : await readPolicy(file);
  keepOffSites(policy?.sites ?? []);
  return policy;
}
