// The address the app serves its own page from. Node's URL gives a custom scheme the origin
// "null", so the check compares the scheme and the host, never the origin.
export const SCHEME = "applycalm";
export const APP_HOST = "app";
export const APP_ADDRESS = `${SCHEME}://${APP_HOST}`;

let trustedDevOrigin: string | undefined;

/** In a dev build, the dev server's pages count as the app's own (scripts/dev.ts). */
export function trustDevOrigin(origin: string): void {
  trustedDevOrigin = origin;
}

/** True when `address` is one of the app's own pages or files, or one at `devOrigin`. */
export function isAddressOf(address: string, devOrigin: string | undefined): boolean {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  if (devOrigin !== undefined && url.origin === devOrigin) return true;
  return url.protocol === `${SCHEME}:` && url.host === APP_HOST && url.username === "";
}

/** True when `address` is one of the app's own pages or files. */
export function isAppAddress(address: string): boolean {
  return isAddressOf(address, trustedDevOrigin);
}
