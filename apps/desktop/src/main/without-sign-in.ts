// What the settings keep of a sign-in goes with its setup or its Codex account.
import type { Settings } from "../shared/settings.ts";

/** `settings` without what they keep of the sign-in of the setup `id`, which goes. */
export function withoutSignIn(settings: Settings, id: string): Settings {
  const { signedIn, signedOut, ...rest } = settings;
  const { [id]: _time, ...times } = signedIn ?? {};
  return {
    ...rest,
    ...(signedIn === undefined ? {} : { signedIn: times }),
    ...(signedOut === undefined ? {} : { signedOut: signedOut.filter((key) => key !== id) }),
  };
}
