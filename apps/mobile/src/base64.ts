/** Few enough bytes at a time for one call to take. */
const CHUNK = 8192;

/** `bytes` in base64, by the phone's own code. */
export function base64Of(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += CHUNK)
    text += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
  return btoa(text);
}
