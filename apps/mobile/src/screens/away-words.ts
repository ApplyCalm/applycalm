// What a person can do about a computer that this phone doesn't reach. It depends on the ways the phone
// has from another network: Tailscale, and ApplyCalm's own server in a build that knows it.
import type { TFunction } from "i18next";

interface Ways {
  /** Whether this build knows ApplyCalm's own server. */
  readonly server: boolean;
  /** Whether the phone has a key to meet its computer there. */
  readonly canMeet: boolean;
  /** Whether the server said that this app is too old for it. */
  readonly tooOld: boolean;
}

interface AwayWords {
  /** Under the notice that the computer can't be reached. */
  readonly help: string;
  /** Over a list from before. */
  readonly short: string;
  /** How the phone connects away from home at all. */
  readonly howTo: string;
}

export function awayWords(t: TFunction, { server, canMeet, tooOld }: Ways): AwayWords {
  if (!server)
    return { help: t("needs.awayHelp"), short: t("needs.awayShort"), howTo: t("help.awayHelp") };
  if (tooOld)
    return {
      help: t("needs.awayHelpOld"),
      short: t("needs.awayShortOld"),
      howTo: t("help.awayHelpOld"),
    };
  if (canMeet)
    return {
      help: t("needs.awayHelpServer"),
      short: t("needs.awayShortServer"),
      howTo: t("help.awayHelpServer"),
    };
  return {
    help: t("needs.awayHelpNotYet"),
    short: t("needs.awayShortNotYet"),
    howTo: t("help.awayHelpNotYet"),
  };
}
