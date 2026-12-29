// Whether a build signs its installers, from the secrets in its environment (docs/RELEASING.md).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Installer } from "./build-target.ts";

const MAC = [
  "CSC_LINK",
  "CSC_KEY_PASSWORD",
  "APPLE_API_KEY",
  "APPLE_API_KEY_ID",
  "APPLE_API_ISSUER",
] as const;
const WINDOWS = [
  "AZURE_TENANT_ID",
  "AZURE_CLIENT_ID",
  "AZURE_CLIENT_SECRET",
  "AZURE_SIGNING_ENDPOINT",
  "AZURE_SIGNING_ACCOUNT",
  "AZURE_SIGNING_PROFILE",
  "AZURE_SIGNING_PUBLISHER",
] as const;

/** The names that hold a secret for signing a Windows installer. */
export const WINDOWS_SECRETS: readonly string[] = WINDOWS;

/** Every name that can hold a signing secret. */
export const SIGNING_SECRETS: readonly string[] = [...MAC, ...WINDOWS];

type Env = Readonly<Record<string, string | undefined>>;

/** Microsoft's signing service, as electron-builder's azureSignOptions names its parts. */
type Azure = Readonly<{
  endpoint: string;
  codeSigningAccountName: string;
  certificateProfileName: string;
  publisherName: string;
}>;

export interface Signing {
  readonly signed: boolean;
  readonly azure?: Azure;
}

/**
 * The value of each of `names`, or undefined when none is set. Half a set is a mistake in the
 * secrets, and an unsigned installer made from it would look like a signed one until it is opened.
 */
function secrets<Name extends string>(names: readonly Name[], env: Env) {
  const missing = names.filter((name) => !env[name]);
  if (missing.length === names.length) return undefined;
  if (missing.length > 0) throw new Error(`To sign this build, also set ${missing.join(", ")}.`);
  return (name: Name): string => env[name] ?? "";
}

export function signingOf(installer: Installer | undefined, env: Env): Signing {
  if (installer === "mac") return { signed: secrets(MAC, env) !== undefined };
  const secret = installer === "windows" ? secrets(WINDOWS, env) : undefined;
  if (secret === undefined) return { signed: false };
  const azure = {
    endpoint: secret("AZURE_SIGNING_ENDPOINT"),
    codeSigningAccountName: secret("AZURE_SIGNING_ACCOUNT"),
    certificateProfileName: secret("AZURE_SIGNING_PROFILE"),
    publisherName: secret("AZURE_SIGNING_PUBLISHER"),
  };
  return { signed: true, azure };
}

/**
 * Runs `pack` with APPLE_API_KEY naming a file, as Apple's notarytool reads the key from one. The
 * secret holds the key's text, so it is put in a file for the length of the pack.
 */
export async function withKeyFile(
  env: NodeJS.ProcessEnv,
  pack: () => Promise<unknown>,
): Promise<void> {
  const key = env["APPLE_API_KEY"];
  if (key?.startsWith("-----BEGIN") !== true) {
    await pack();
    return;
  }
  const folder = mkdtempSync(join(tmpdir(), "applycalm-key-"));
  try {
    const file = join(folder, "key.p8");
    writeFileSync(file, key, { mode: 0o600 });
    env["APPLE_API_KEY"] = file;
    await pack();
  } finally {
    env["APPLE_API_KEY"] = key;
    rmSync(folder, { recursive: true, force: true });
  }
}
