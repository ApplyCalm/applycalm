// Which picture of a recording the player is at while old ones go and new ones come (Recording.tsx).
import type { RecordedPicture } from "../../shared/recording-calls.ts";

const same = (one: RecordedPicture, other: RecordedPicture) =>
  one.run === other.run && one.at === other.at;

/** `listed`, with each picture known before as it was, so one on show is not loaded again. */
export const withKnown = (
  known: readonly RecordedPicture[],
  listed: readonly RecordedPicture[],
): readonly RecordedPicture[] =>
  listed.map((one) => known.find((before) => same(before, one)) ?? one);

/**
 * The place of `on` in `pictures`, the oldest first, or of the one after it once it is gone. The
 * first one's, while none was picked.
 */
export function placeOf(
  pictures: readonly RecordedPicture[],
  on: RecordedPicture | undefined,
): number {
  if (on === undefined) return 0;
  const own = pictures.findIndex((one) => same(one, on));
  const at = own === -1 ? pictures.findIndex((one) => one.at > on.at) : own;
  return at === -1 ? pictures.length - 1 : at;
}
