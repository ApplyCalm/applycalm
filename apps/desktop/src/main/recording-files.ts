// The files of the recordings (T3_FEATURES §7), written, deleted and copied one after another, so
// Delete recording leaves no picture that was on its way to the disk, and an export finds every
// file it began to copy.
import { keepRecorded, removeRecording, sweepRecordings } from "@applycalm/core/recordings";
import { fileWriters } from "./file-writers.ts";
import { oneAtATime } from "./one-at-a-time.ts";

type Pictures = Parameters<typeof keepRecorded>[2];

const queue = oneAtATime();
/** When the person last deleted each application's recording. */
const deletedAt = new Map<number, number>();

let hears: (application: number) => void = () => undefined;

/** Has `hear` told of each application whose recording got pictures or lost old ones. */
export function onRecordingChanged(hear: (application: number) => void): void {
  hears = hear;
}

/** Keeps `pictures` of `application` made since its recording was last deleted. */
export async function keepPictures(
  folder: string,
  application: number,
  pictures: Pictures,
): Promise<void> {
  await fileWriters.write(application, () =>
    queue.inTurn(async () => {
      const since = deletedAt.get(application) ?? 0;
      const left = pictures.filter(({ at }) => at > since);
      if (left.length === 0) return;
      await keepRecorded(folder, application, left);
      hears(application);
    }),
  );
}

/** Deletes the pictures that are past their days. */
export const sweepOld = (folder: string): Promise<void> =>
  queue.inTurn(async () => {
    for (const application of await sweepRecordings(folder, Date.now())) hears(application);
  });

/** Runs `copy`, which reads the files of the recordings, while none of them changes. */
export const withRecordingsStill = <T>(copy: () => Promise<T>): Promise<T> => queue.inTurn(copy);

/** Deletes the recording of `application`, also what waits to be written of it. */
export async function deleteRecording(folder: string, application: number): Promise<void> {
  deletedAt.set(application, Date.now());
  await fileWriters.write(application, () =>
    queue.inTurn(() => removeRecording(folder, application)),
  );
}
