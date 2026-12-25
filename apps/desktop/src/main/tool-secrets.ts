// The sensitive variables of the providers' tools, each encrypted by the system's own key store. The
// settings name them, and the page never gets a value back. Nothing here runs until one is saved.
import { readFileSync } from "node:fs";
import { rename } from "node:fs/promises";
import { isMissing, writePrivateFile } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import type { SafeStorage } from "electron";
import type { ProviderId } from "../shared/providers.ts";

/** Electron's `safeStorage`, or a test's stand-in. Encrypted text is base64. */
export interface Encryption {
  readonly available: () => boolean;
  readonly encrypt: (text: string) => string;
  readonly decrypt: (text: string) => string;
}

type SystemStore = Pick<
  SafeStorage,
  "isEncryptionAvailable" | "getSelectedStorageBackend" | "encryptString" | "decryptString"
>;

/** The system's own key store. A Linux desktop with none makes Electron use a key anyone knows. */
export const systemEncryption = (store: SystemStore, platform: NodeJS.Platform): Encryption => ({
  // macOS and Windows always have one, and asking for the Mac's Keychain may show the person a box.
  available: () =>
    platform !== "linux" ||
    (store.isEncryptionAvailable() && store.getSelectedStorageBackend() !== "basic_text"),
  encrypt: (text) => store.encryptString(text).toString("base64"),
  decrypt: (text) => store.decryptString(Buffer.from(text, "base64")),
});

export class SecretUnreadable extends Error {
  readonly variable: string;
  constructor(variable: string, options?: ErrorOptions) {
    super(`ApplyCalm cannot read the saved value of ${variable}. Type it again.`, options);
    this.variable = variable;
  }
}

const Values = Schema.Record(Schema.String, Schema.String);
type Values = typeof Values.Type;
const FileSchema = Schema.Struct({
  version: Schema.Literal(1),
  kept: Schema.Record(Schema.String, Values),
});
const readFileJson = Schema.decodeUnknownOption(Schema.fromJsonString(FileSchema));

function savedIn(file: string): Readonly<Record<string, Values>> {
  try {
    // The settings still name what a damaged file held, so each start and the page say it is gone.
    return Option.getOrUndefined(readFileJson(readFileSync(file, "utf8")))?.kept ?? {};
  } catch (error) {
    if (isMissing(error)) return {};
    throw error;
  }
}

const same = (one: Values, other: Values) =>
  Object.keys(one).length === Object.keys(other).length &&
  Object.entries(one).every(([name, value]) => other[name] === value);

export function toolSecrets(file: string, encryption: Encryption) {
  let read: Readonly<Record<string, Values>> | undefined;
  const all = () => (read ??= savedIn(file));
  const of = (provider: ProviderId): Values => all()[provider] ?? {};
  return {
    available: encryption.available,
    encrypt: encryption.encrypt,
    /** The encrypted values of `provider`, by the variable's name. */
    of,
    /** The value of one variable, for a start of the tool. */
    open: (provider: ProviderId, name: string): string => {
      try {
        const value = of(provider)[name];
        if (value === undefined) throw new Error("No value is saved");
        return encryption.decrypt(value);
      } catch (cause) {
        throw new SecretUnreadable(name, { cause });
      }
    },
    /** Saves `values`, already encrypted, as all that `provider` has. */
    set: async (provider: ProviderId, values: Values): Promise<void> => {
      if (same(of(provider), values)) return;
      const { [provider]: _before, ...others } = all();
      const kept = Object.keys(values).length === 0 ? others : { ...others, [provider]: values };
      const next = `${file}.next`;
      await writePrivateFile(next, `${JSON.stringify({ version: 1, kept })}\n`, { flush: true });
      await rename(next, file);
      read = kept;
    },
  };
}

export type ToolSecrets = ReturnType<typeof toolSecrets>;
