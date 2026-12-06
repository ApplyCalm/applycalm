// The provider the person confirmed for their Codex, kept in the app's data folder. ApplyCalm asks
// once, and the answer holds until their Codex settings name another (ARCHITECTURE §3.3).
import { readFile } from "node:fs/promises";
import { writePrivateFile } from "@applycalm/core/private-file";
import { Schema } from "effect";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import { isMissing } from "./file-errors.ts";

const ProviderSchema = Schema.Struct({
  name: Schema.NullOr(Schema.String),
  address: Schema.NullOr(Schema.String),
});
const parseProvider = Schema.decodeUnknownSync(Schema.fromJsonString(ProviderSchema));

export interface ProviderStore {
  /** The confirmed provider, or undefined when the person has confirmed none. */
  readonly read: () => Promise<ConfirmedProvider | undefined>;
  readonly write: (provider: ConfirmedProvider) => Promise<void>;
}

/** The store in `file`, which holds one provider as JSON. */
export function providerStore(file: string): ProviderStore {
  return {
    read: async () => {
      try {
        return parseProvider(await readFile(file, "utf8"));
      } catch (error) {
        if (isMissing(error)) return undefined;
        throw error;
      }
    },
    write: (provider) => writePrivateFile(file, `${JSON.stringify(provider)}\n`),
  };
}
