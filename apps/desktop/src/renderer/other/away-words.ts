// What a person can check while the other computer can't be reached. It depends on the ways this one
// has to it from another network: Tailscale, and ApplyCalm's own server in a build that knows it.
import type { TFunction } from "i18next";
import type { PairedComputer } from "../../shared/other-computer.ts";

export function awayHelp(t: TFunction, { server }: Pick<PairedComputer, "server">): string {
  if (server === undefined) return t("other.awayHelp");
  const words = {
    ready: t("other.awayHelpServer"),
    notYet: t("other.awayHelpNotYet"),
    tooOld: t("other.awayHelpOld"),
  };
  return words[server];
}

/** Whether an update of this computer's ApplyCalm is what helps. */
export const needsUpdateHere = ({
  connection,
  server,
}: Pick<PairedComputer, "connection" | "server">): boolean =>
  connection === "updatePhone" || (connection === "away" && server === "tooOld");
