// The sensitive variables of the providers' tools, each encrypted by the system's own key store. The
// settings name them, and the page never gets a value back. Nothing here runs until one is saved.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { rename } from "node:fs/promises";
import { promisify } from "node:util";
import { isMissing, writePrivateFile } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import type { SafeStorage } from "electron";
import type { ToolKey } from "../shared/providers.ts";
import { isFileError } from "./file-errors.ts";

/** Electron's `safeStorage`, or a test's stand-in. Encrypted text is base64. */
export interface Encryption {
  /** Whether a value can be locked now. On Linux the system may ask the person to open their store. */
  readonly available: () => boolean;
  /** Whether this computer has a key store at all, which opens none and asks nobody. */
  readonly there: () => Promise<boolean>;
  readonly encrypt: (text: string) => string;
  readonly decrypt: (text: string) => string;
}

const ANSWER_MS = 2000;

export type SystemStore = Pick<
  SafeStorage,
  "isEncryptionAvailable" | "getSelectedStorageBackend" | "encryptString" | "decryptString"
>;
type Backend = ReturnType<SystemStore["getSelectedStorageBackend"]>;

/** What each key store that Electron can use is called on the session bus. It knows no other. */
const STORES: Readonly<Partial<Record<Backend, string>>> = {
  gnome_libsecret: "org.freedesktop.secrets",
  kwallet: "org.kde.kwalletd",
  kwallet5: "org.kde.kwalletd5",
  kwallet6: "org.kde.kwalletd6",
};

/** The names on the session bus, those of the programs that run and of those it can start. */
async function namesOnBus(): Promise<string> {
  const bus = "org.freedesktop.DBus";
  const ask = ["call", "--session", "--dest", bus, "--object-path", "/org/freedesktop/DBus"];
  const said = await Promise.all(
    ["ListNames", "ListActivatableNames"].map((method) =>
      promisify(execFile)("gdbus", [...ask, "--method", `${bus}.${method}`], {
        timeout: ANSWER_MS,
      }),
    ),
  );
  return said.map(({ stdout }) => stdout).join("");
}

async function isOnBus(store: string, names: () => Promise<string>): Promise<boolean> {
  try {
    return (await names()).includes(`'${store}'`);
  } catch {
    // With no way to ask, locking a value says whether it worked.
    return true;
  }
}

/** The system's own key store. A Linux desktop with none makes Electron use a key anyone knows. */
export function systemEncryption(
  store: SystemStore,
  platform: NodeJS.Platform,
  names = namesOnBus,
): Encryption {
  const linux = platform === "linux";
  const used = () => STORES[store.getSelectedStorageBackend()];
  return {
    there: async () => {
      const name = linux ? used() : undefined;
      return !linux || (name !== undefined && (await isOnBus(name, names)));
    },
    // macOS and Windows always have one, and asking for the Mac's Keychain may show the person a box.
    available: () => !linux || (used() !== undefined && store.isEncryptionAvailable()),
    encrypt: (text) => store.encryptString(text).toString("base64"),
    decrypt: (text) => store.decryptString(Buffer.from(text, "base64")),
  };
}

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

type Kept = Readonly<Record<string, Values>>;

function savedIn(file: string): Kept {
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

/** The values of one reading of the file, or null where it can't be read. */
const valuesIn = (kept: () => Kept | null, { decrypt }: Pick<Encryption, "decrypt">) => ({
  /** The encrypted values of `key`, by the variable's name, or null where nothing reads them. */
  of: (key: ToolKey): Values | null => {
    const all = kept();
    return all && (all[key] ?? {});
  },
  /** The value of one variable, for a start of the tool. */
  open: (key: ToolKey, name: string): string => {
    try {
      const value = kept()?.[key]?.[name];
      if (value === undefined) throw new Error("No value is saved");
      return decrypt(value);
    } catch (cause) {
      throw new SecretUnreadable(name, { cause });
    }
  },
});
export type SecretValues = ReturnType<typeof valuesIn>;

/** What the file holds, read once, and written again where a value was taken away. */
function keptIn(file: string) {
  let read: Kept | undefined;
  const all = () => (read ??= savedIn(file));
  // A file nobody can read, as one of another user, stops only the start that needs a value of it.
  const readable = () => {
    try {
      return all();
    } catch (error) {
      if (isFileError(error)) return null;
      throw error;
    }
  };
  const write = async (kept: Kept) => {
    const next = `${file}.next`;
    await writePrivateFile(next, `${JSON.stringify({ version: 1, kept })}\n`, { flush: true });
    await rename(next, file);
  };
  // The file may still hold a value that a save took away.
  let owed = false;
  const settle = async () => {
    if (!owed) return;
    try {
      await write(all());
      owed = false;
    } catch (error) {
      // The save itself counts, and the next one writes the file again.
      if (!isFileError(error)) throw error;
    }
  };
  return {
    all,
    readable,
    write,
    settle,
    become: (kept: Kept) => {
      read = kept;
    },
    /** Writes the file again as what now stands, at once or with the next save. */
    rewrite: () => {
      owed = true;
      return settle();
    },
  };
}

export function toolSecrets(file: string, encryption: Encryption) {
  const { all, readable, write, settle, become, rewrite } = keptIn(file);
  const { of, open } = valuesIn(readable, encryption);
  return {
    available: encryption.available,
    there: encryption.there,
    encrypt: encryption.encrypt,
    of,
    open,
    /** Takes a value out of the file that a save before this one could not. */
    settle,
    /** Drops the values of a `key` the settings hold no more, now or at the next save. */
    drop: async (key: ToolKey): Promise<void> => {
      const kept = readable();
      // Nothing can be taken out of a file nobody can read.
      if (kept?.[key] === undefined) return;
      const { [key]: _gone, ...others } = kept;
      become(others);
      await rewrite();
    },
    /** The values as they are now, whatever is saved later. */
    now: (): SecretValues => {
      const kept = readable();
      return valuesIn(() => kept, encryption);
    },
    /**
     * Keeps `values`, already encrypted, as all that `key` has, once `save` has saved the
     * settings that name them. Both are in the file by then, and a reader gets the new ones from
     * the moment the settings `stand`. When `save` fails, the ones before stay.
     */
    set: async (
      key: ToolKey,
      values: Values,
      save: (stand: () => void) => Promise<unknown> = (stand) => Promise.resolve(stand()),
    ): Promise<void> => {
      const { [key]: before = {}, ...others } = all();
      if (same(before, values)) {
        await save(() => {});
        await settle();
        return;
      }
      await write({ ...others, [key]: { ...before, ...values } });
      try {
        await save(() =>
          become(Object.keys(values).length === 0 ? others : { ...others, [key]: values }),
        );
      } finally {
        await rewrite();
      }
    },
  };
}

export type ToolSecrets = ReturnType<typeof toolSecrets>;
