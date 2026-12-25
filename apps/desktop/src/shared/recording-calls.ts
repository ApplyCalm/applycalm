// What the page asks of an application's recording (tab-recorder.ts), and what it is told.
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";
import { PictureAddressSchema } from "./job-pictures.ts";

const at = {
  run: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  /** When the picture was made, in milliseconds since 1970. */
  at: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
};
const RecordedPicturesSchema = Schema.Array(Schema.Struct(at));
export type RecordedPicture = (typeof RecordedPicturesSchema.Type)[number];
export const parseRecordedPictures = Schema.decodeUnknownSync(RecordedPicturesSchema);

export const RecordedAskSchema = Schema.Struct({ application: ApplicationIdSchema, ...at });
export const parseRecordedOf = Schema.decodeUnknownSync(ApplicationIdSchema);
export const parseRecordedAddress = Schema.decodeUnknownSync(PictureAddressSchema);

/** The IPC channels of the recordings. No phone may call them, so phone-calls.ts lists none. */
export const RECORDING_CHANNELS = {
  list: "recording:list",
  picture: "recording:picture",
  remove: "recording:remove",
  changed: "recording:changed",
} as const;

/** The page's calls for the recordings, beside the others of the bridge. */
export interface RecordingBridge {
  /** The pictures recorded of `application`, the oldest first. */
  readonly listRecording: (application: string) => Promise<readonly RecordedPicture[]>;
  /** A picture as an address the page draws, or null when it is gone. */
  readonly recordedPicture: (ask: typeof RecordedAskSchema.Type) => Promise<string | null>;
  readonly removeRecording: (application: string) => Promise<void>;
  /** Hears whose recording got pictures or lost old ones, until the call this gives back. */
  readonly onRecordingChanged: (hear: (application: string) => void) => () => void;
}
