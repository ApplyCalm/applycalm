import { useTranslation } from "react-i18next";
import type { SideQuestion } from "../../shared/side-chat.ts";

/** How a question of the side chat stands, or why it has no answer. One with an answer says it. */
export function useSideWords({ state, why }: SideQuestion): string | undefined {
  const { t } = useTranslation();
  if (state === "answered") return undefined;
  if (state === "working") return t("side.working");
  if (state === "stopped") return t("side.stopped");
  if (state === "appClosed") return t("side.appClosed");
  const reasons = {
    outOfTime: t("feed.helper.outOfTime"),
    noAnswer: t("feed.helper.noAnswer"),
    notReady: t("feed.helper.notReady"),
    providerChanged: t("feed.helper.providerChanged"),
    siteTakenBack: t("side.siteTakenBack"),
    providerUnconfirmed: t("side.providerUnconfirmed"),
  };
  return reasons[why ?? "noAnswer"];
}
