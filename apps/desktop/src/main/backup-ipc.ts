// Settings' Restore from a copy (PRD §5): the person picks a folder, reads what it holds and what
// will happen, and says yes. The page never names a path: it confirms the folder picked last. The
// notice about a damaged workspace that an empty one took the place of is served here too.
import { app, type BrowserWindow, dialog, shell } from "electron";
import { Schema } from "effect";
import { type BackupChoice, KEPT_CHANNELS } from "../shared/backup.ts";
import { CHANNELS } from "../shared/bridge.ts";
import { keptDamaged, putDamagedAway } from "./empty-start.ts";
import { handle } from "./ipc.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import { quitAtOnce } from "./quit.ts";
import { startAgain } from "./start-again.ts";
import { stamp, stampedAt } from "./workspace-export.ts";
import { asideOf, BackupRefused, readBackup, stageBackup } from "./workspace-restore.ts";

/** What the backup's calls work on, and who hears of a failure the page has no words for. */
interface BackupServices {
  /** The app's data folder. */
  readonly data: string;
  readonly failed: (error: unknown) => void;
}

/** Serves where the damaged workspace in `data` is kept, and what the person does about the notice. */
function serveKept(window: BrowserWindow, { data, failed }: BackupServices): void {
  const { Undefined } = Schema;
  /** What went wrong shows in the app's own notice, as nothing in the page waits for it. */
  const told = async <T>(work: Promise<T>): Promise<T | null> => {
    try {
      return await work;
    } catch (error) {
      failed(error);
      return null;
    }
  };
  handle(window, KEPT_CHANNELS.get, Undefined, async () => (await told(keptDamaged(data))) ?? null);
  handle(window, KEPT_CHANNELS.show, Undefined, async () => {
    const kept = await told(keptDamaged(data));
    if (kept) shell.showItemInFolder(kept.folder);
  });
  handle(window, KEPT_CHANNELS.putAway, Undefined, async () => {
    await told(putDamagedAway(data));
  });
}

/** Serves the choice of a copy and its restore in `data`, never beside an export of `exporting`. */
export function serveBackup(
  window: BrowserWindow,
  services: BackupServices,
  exporting: OneAtATime,
): void {
  const { data } = services;
  let chosen: { readonly folder: string; readonly time: string } | undefined;
  const choose = async (): Promise<BackupChoice> => {
    chosen = undefined;
    const picked = await dialog.showOpenDialog(window, {
      // The workspace a restore set aside is in a folder macOS hides.
      properties: ["openDirectory", "showHiddenFiles"],
    });
    const source = picked.filePaths[0];
    if (picked.canceled || source === undefined) return { kind: "cancelled" };
    try {
      const backup = await readBackup(data, source);
      const time = stamp(new Date());
      chosen = { folder: backup.folder, time };
      const made = stampedAt(backup.folder)?.toISOString() ?? null;
      return { kind: "ready", ...backup, made, aside: asideOf(data, time) };
    } catch (error) {
      if (error instanceof BackupRefused) return { kind: "refused", reason: error.reason };
      throw error;
    }
  };
  const restore = async (): Promise<void> => {
    if (chosen === undefined) throw new Error("No copy of a workspace is chosen");
    const { folder, time } = chosen;
    chosen = undefined;
    await stageBackup(data, folder, time);
    // The quit ends the agent's work first, as any quit does, and the next start uses the copy.
    startAgain(app);
    quitAtOnce();
  };
  serveKept(window, services);
  handle(window, CHANNELS.chooseBackup, Schema.Undefined, () => exporting.inTurn(choose));
  handle(window, CHANNELS.restoreBackup, Schema.Undefined, () => exporting.inTurn(restore));
}
