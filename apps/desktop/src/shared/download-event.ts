// What the feed says of a file a page gave (ARCHITECTURE §4.5).
import { DownloadWhy } from "@applycalm/core/run-events";
import { Schema } from "effect";

export const DownloadEventSchema = Schema.Struct({
  kind: Schema.Literal("download"),
  file: Schema.String,
  kept: Schema.Boolean,
  why: Schema.optionalKey(DownloadWhy),
  at: Schema.String,
});
