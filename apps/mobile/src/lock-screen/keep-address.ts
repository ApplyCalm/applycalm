/** The part of the phone's system that tells by which address the app was opened. */
interface Addresses {
  readonly getInitialURL: () => Promise<string | null | undefined>;
  readonly addEventListener: (
    opened: "url",
    hears: (event: { readonly url: string }) => void,
  ) => unknown;
}

type Hears = (address: string) => void;

/**
 * Hears each address the app is opened by from now on, and keeps the last until the screens follow,
 * as the app may run behind the phone's lock when the person taps, with no screen yet. Gives what
 * follows the addresses, which gives what ends that.
 */
export function keepAddress(system: Addresses): (hears: Hears) => () => void {
  let kept: string | undefined;
  let follower: Hears | undefined;
  let opened = false;
  const heard = (address: string) => {
    if (follower === undefined) kept = address;
    else follower(address);
  };
  system.addEventListener("url", ({ url }) => {
    opened = true;
    heard(url);
  });
  const start = async () => {
    const first = await system.getInitialURL();
    if (typeof first === "string" && !opened) heard(first);
  };
  void start();
  return (hears) => {
    follower = hears;
    if (kept !== undefined) hears(kept);
    kept = undefined;
    return () => {
      if (follower === hears) follower = undefined;
    };
  };
}
