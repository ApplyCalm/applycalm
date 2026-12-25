// The page's calls for an application's recording, which only the person's own page may make. Its
// pictures go nowhere else: no tool of the agent's reads them and no phone may ask (T3_FEATURES §7).
import {
  recordedBytes,
  recordedPictures,
  removeRecording,
  sweepRecordings,
} from "@applycalm/core/recordings";
import type { BrowserWindow } from "electron";
import { ApplicationIdSchema } from "../shared/job.ts";
import { RECORDING_CHANNELS, RecordedAskSchema } from "../shared/recording-calls.ts";
import { fileWriters } from "./file-writers.ts";
import { handle } from "./ipc.ts";

const SWEEP_MS = 24 * 60 * 60 * 1000;

/** Answers the page's calls for the recordings in the workspace `folder`, and lets old ones go. */
export function serveRecordings(
  window: BrowserWindow,
  folder: string,
  failed: (error: unknown) => void,
): void {
  handle(window, RECORDING_CHANNELS.list, ApplicationIdSchema, (application) =>
    recordedPictures(folder, Number(application)),
  );
  handle(window, RECORDING_CHANNELS.picture, RecordedAskSchema, async ({ application, ...at }) => {
    const bytes = await recordedBytes(folder, Number(application), at);
    if (bytes === null) return null;
    return `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;
  });
  handle(window, RECORDING_CHANNELS.remove, ApplicationIdSchema, async (given) => {
    const id = Number(given);
    await fileWriters.write(id, () => removeRecording(folder, id));
  });
  const sweep = () => void sweepRecordings(folder, Date.now()).catch(failed);
  sweep();
  setInterval(sweep, SWEEP_MS);
}
