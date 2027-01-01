// The names a phone may give itself, when it asks to be allowed and later.
import { Schema } from "effect";

// Control characters, line breaks and the marks that turn the direction of words. The computer
// shows a phone's name beside Allow, where these could make it read as something else.
const DISGUISES = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x2028, 0x202e],
  [0x2066, 0x2069],
] as const;
// What Unicode draws nothing for (Default_Ignorable_Code_Point), and the empty braille cell. Many
// have a use inside a name, but a name of these alone would show as none. They are listed because
// the phone's JavaScript engine may not know the property by its name.
const UNSEEN = [
  [0xad, 0xad],
  [0x34f, 0x34f],
  [0x61c, 0x61c],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x200b, 0x200f],
  [0x2060, 0x206f],
  [0x2800, 0x2800],
  [0x3164, 0x3164],
  [0xfe00, 0xfe0f],
  [0xffa0, 0xffa0],
  [0xfff0, 0xfff8],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0000, 0xe0fff],
] as const;
const among = (letter: string, ranges: readonly (readonly [number, number])[]) => {
  const code = letter.codePointAt(0) ?? 0;
  return ranges.some(([first, last]) => code >= first && code <= last);
};
const showsPlainly = (name: string) => {
  const letters = Array.from(name);
  return (
    letters.some((letter) => /\S/.test(letter) && !among(letter, UNSEEN)) &&
    !letters.some((letter) => among(letter, DISGUISES))
  );
};
/** The longest name the computer takes. */
export const MOST_LETTERS = 60;
/** What a phone calls itself, which the computer shows beside Allow and in Settings. */
export const PhoneName = Schema.String.check(
  Schema.isBetweenLength(1, MOST_LETTERS),
  Schema.makeFilter(showsPlainly),
);
/** What a phone asks to be called. The computer knows by the connection which phone it is. */
export const PhoneRenamed = Schema.Struct({ name: PhoneName });
