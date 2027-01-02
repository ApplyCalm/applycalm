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
  /** Which of `help` and `howTo` send the person to Tailscale, and so stand over its steps. */
  readonly steps: readonly ("help" | "howTo")[];
}

interface TailscaleStep {
  readonly step: "computer" | "home" | "phone" | "try";
  readonly words: string;
  /** What to do once the button under `words` was of use. */
  readonly afterButton?: string;
}

/** What sets Tailscale up, in the order of the computer's own guide (TailscaleGuide.tsx there). */
export const tailscaleSteps = (t: TFunction): readonly TailscaleStep[] => [
  { step: "computer", words: t("help.tailscale.computer") },
  { step: "home", words: t("help.tailscale.home") },
  { step: "phone", words: t("help.tailscale.phone"), afterButton: t("help.tailscale.signIn") },
  { step: "try", words: t("help.tailscale.try") },
];

export function awayWords(t: TFunction, { server, canMeet, tooOld }: Ways): AwayWords {
  if (!server)
    return {
      help: t("needs.awayHelp"),
      short: t("needs.awayShort"),
      howTo: t("help.awayHelp"),
      steps: ["help", "howTo"],
    };
  if (tooOld)
    return {
      help: t("needs.awayHelpOld"),
      short: t("needs.awayShortOld"),
      howTo: t("help.awayHelpOld"),
      steps: [],
    };
  if (canMeet)
    return {
      help: t("needs.awayHelpServer"),
      short: t("needs.awayShortServer"),
      howTo: t("help.awayHelpServer"),
      steps: [],
    };
  return {
    help: t("needs.awayHelpNotYet"),
    short: t("needs.awayShortNotYet"),
    howTo: t("help.awayHelpNotYet"),
    steps: ["howTo"],
  };
}
