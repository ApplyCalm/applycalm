// The provider the person confirmed for their Codex, kept in the app's data folder. ApplyCalm asks
// once, and the answer holds until their Codex settings name another (ARCHITECTURE §3.3).
import { type BigIntStats, constants } from "node:fs";
import { lstat, open, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { PRIVATE_FILE_MODE } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import {
  type AccountFolderChanged,
  type AccountRemoved,
  checkProviderFolder as checkFolder,
  CodexHomeChanged,
  inProviderOrder,
  providerLocation,
} from "./codex-accounts.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import { isFolder, isLoop, isMissing, isNotFolder, isRefused } from "./file-errors.ts";

const ProviderSchema = Schema.Struct({
  name: Schema.NullOr(Schema.String),
  address: Schema.NullOr(Schema.String),
  backend: Schema.optionalKey(Schema.String),
  hash: Schema.optionalKey(Schema.String),
});
const parseProvider = Schema.decodeUnknownOption(Schema.fromJsonString(ProviderSchema));

export interface ProviderStore {
  /** The confirmed provider, or undefined when the person has confirmed none. */
  readonly read: () => Promise<ConfirmedProvider | undefined>;
  readonly write: (provider: ConfirmedProvider) => Promise<void>;
}

type Location = Awaited<ReturnType<typeof providerLocation>>;

export class InvalidProviderFile extends Error {}

/** What stops a turn before Codex starts: an account or a folder that is gone, or a wrong file. */
export type TurnStop =
  | CodexHomeChanged
  | AccountFolderChanged
  | AccountRemoved
  | InvalidProviderFile;

async function regularFile(path: string) {
  const info = await lstat(path, { bigint: true });
  if (!info.isFile() || info.nlink !== 1n) throw new InvalidProviderFile();
  return info;
}

async function checkFile(target: Location) {
  await checkFolder(target);
  return regularFile(target.path);
}

function sameFile(opened: BigIntStats, seen: BigIntStats) {
  if (seen.dev !== opened.dev || seen.ino !== opened.ino) throw new InvalidProviderFile();
}

async function openUnfollowed(path: string) {
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  try {
    return await open(path, flags);
  } catch (error) {
    if (isLoop(error)) return undefined;
    // A socket never opens, and a link without O_NOFOLLOW can fail at its target. The name says which.
    const seen = await lstat(path);
    if (seen.isSymbolicLink()) return undefined;
    if (!seen.isFile()) throw new InvalidProviderFile();
    throw error;
  }
}

// A link can carry another account's confirmation. It confirms nothing, so the lockdown asks again
// and the save replaces the link itself. The name is checked after the open, as Windows has no
// O_NOFOLLOW and opens a link's target.
async function readProvider(file: string) {
  const target = await providerLocation(file);
  await checkFolder(target);
  const handle = await openUnfollowed(target.path);
  if (handle === undefined) return undefined;
  try {
    const opened = await handle.stat({ bigint: true });
    if ((await lstat(target.path)).isSymbolicLink()) return undefined;
    if (!opened.isFile()) throw new InvalidProviderFile();
    if (opened.nlink !== 1n) return undefined;
    sameFile(opened, await checkFile(target));
    const parsed = parseProvider(await handle.readFile("utf8"));
    // Text that holds no provider confirms nothing, as a folder in its place does.
    if (Option.isNone(parsed)) throw new InvalidProviderFile();
    return parsed.value;
  } finally {
    await handle.close();
  }
}

async function checkDestination(target: Location) {
  try {
    await checkFolder(target);
  } catch (error) {
    if (isMissing(error)) throw new CodexHomeChanged({ home: dirname(target.path) });
    throw error;
  }
  try {
    const info = await lstat(target.path);
    if (!info.isFile() && !info.isSymbolicLink()) throw new InvalidProviderFile();
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

async function discard(staged: Location, opened: BigIntStats, failure: unknown) {
  try {
    sameFile(opened, await checkFile(staged));
    await rm(staged.path);
  } catch (error) {
    // A file or folder that changed under the save is not ours to delete. Its failure still rises.
    if (isMissing(error) || error instanceof CodexHomeChanged) return;
    if (error instanceof InvalidProviderFile) return;
    throw new AggregateError([failure, error], "Could not discard the provider confirmation.", {
      cause: error,
    });
  }
}

// Stage beside the confirmation, so the next save or Remove clears a save a crash interrupted.
async function writeProvider(file: string, provider: ConfirmedProvider) {
  const target = await providerLocation(file);
  await checkDestination(target);
  const staged = { root: target.root, path: `${target.path}.next` };
  await rm(staged.path, { force: true });
  const handle = await open(staged.path, "wx", PRIVATE_FILE_MODE);
  let opened: BigIntStats | undefined;
  try {
    try {
      opened = await handle.stat({ bigint: true });
      sameFile(opened, await checkFile(staged));
      await handle.chmod(PRIVATE_FILE_MODE);
      await handle.writeFile(`${JSON.stringify(provider)}\n`);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await checkDestination(target);
    sameFile(opened, await checkFile(staged));
    await rename(staged.path, target.path);
  } catch (error) {
    if (opened) await discard(staged, opened, error);
    throw error;
  }
}

function turnStop(error: unknown, file: string): TurnStop {
  if (error instanceof CodexHomeChanged || error instanceof InvalidProviderFile) return error;
  if (isLoop(error) || isFolder(error)) return new InvalidProviderFile();
  if (isNotFolder(error) || isRefused(error)) return new CodexHomeChanged({ home: dirname(file) });
  throw error;
}

// A changed folder can stop the turn before the harness gets to check its home.
export async function providerForTurn(file: string) {
  try {
    return await providerStore(file).read();
  } catch (error) {
    return turnStop(error, file);
  }
}

/** Keeps `provider` in `file`, or gives what stops the turn that would have used it. */
export async function saveForTurn(
  file: string,
  provider: ConfirmedProvider,
): Promise<TurnStop | undefined> {
  try {
    await providerStore(file).write(provider);
    return undefined;
  } catch (error) {
    return turnStop(error, file);
  }
}

/** The store in `file`, which holds one provider as JSON. */
export function providerStore(file: string): ProviderStore {
  return {
    read: () =>
      inProviderOrder(file, async () => {
        try {
          return await readProvider(file);
        } catch (error) {
          if (isMissing(error)) return undefined;
          throw error;
        }
      }),
    write: (provider) => inProviderOrder(file, () => writeProvider(file, provider)),
  };
}
