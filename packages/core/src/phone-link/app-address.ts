// The address a tap on the lock screen opens the phone app with. Any other app or page can use it too, so
// it says which screen to show and can do nothing there.

/** What the app's own addresses begin with. app.config.ts tells the iPhone. */
export const SCHEME = "applycalm";

const LIST = `${SCHEME}://needs`;
const APPLICATION = `${SCHEME}://application/`;

/** What a tap shows: one application, or the list of all where it names none. */
export interface Tap {
  readonly application: string | undefined;
}

export const addressOf = (application?: string): string =>
  application === undefined ? LIST : `${APPLICATION}${application}`;

/** What `address` shows, where it is one of the app's own. */
export function tapAt(address: string | null | undefined): Tap | undefined {
  if (address === LIST) return { application: undefined };
  if (!address?.startsWith(APPLICATION)) return undefined;
  const application = address.slice(APPLICATION.length);
  return /^\d{1,9}$/.test(application) ? { application } : undefined;
}
