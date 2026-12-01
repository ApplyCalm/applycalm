// The address the app serves its own page from. Node's URL gives a custom scheme the origin
// "null", so the check compares the scheme and the host, never the origin.
export const SCHEME = "applycalm";
export const APP_HOST = "app";
export const APP_ADDRESS = `${SCHEME}://${APP_HOST}`;

/** True when `address` is one of the app's own pages or files. */
export function isAppAddress(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  return url.protocol === `${SCHEME}:` && url.host === APP_HOST && url.username === "";
}
