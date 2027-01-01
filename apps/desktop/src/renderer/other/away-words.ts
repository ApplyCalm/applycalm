// What a person can check while the other computer can't be reached. It depends on the ways this one
// has to it from another network: Tailscale, and ApplyCalm's own server in a build that knows it.
import type { TFunction } from "i18next";
import type { PairedComputer } from "../../shared/other-computer.ts";

/** Each text is a paragraph of its own. */
export function awayHelp(
  t: TFunction,
  { server }: Pick<PairedComputer, "server">,
  computer: string,
): readonly string[] {
  if (server === undefined) return [t("other.awayHelp")];
  const words = {
    ready: [t("other.awayHelpServer", { computer }), t("other.awayHelpServerFar", { computer })],
    notYet: [t("other.awayHelpNotYet", { computer })],
    tooOld: [t("other.awayHelpOld")],
  };
  return words[server];
}

type Standing = Pick<PairedComputer, "connection" | "server">;

/** Whether an update of this computer's ApplyCalm is what helps. */
export const needsUpdateHere = ({ connection, server }: Standing): boolean =>
  connection === "updatePhone" || (connection === "away" && server === "tooOld");

/** What the line over a live page says under the lost connection: what became of the person's `last`
 * press before what to check, and the latter alone without one. An update is always explained. */
export function lineHelp(view: Standing, check: readonly string[], last: string | undefined) {
  if (last === undefined) return check;
  return needsUpdateHere(view) ? [last, ...check] : [last];
}
