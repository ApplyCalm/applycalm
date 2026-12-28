import { useTranslation } from "react-i18next";
import type { StartsWith } from "../../shared/shown-agent.ts";
import { recipientOf } from "../find/recipient.ts";

/** Who gets the text at the press beside it. */
export function useGoesTo(agent: StartsWith): string {
  const { t } = useTranslation();
  const { name, vendor } = recipientOf(t, agent);
  return vendor === undefined
    ? t("cvBuild.page.goesToAccount", { name })
    : t("cvBuild.page.goesTo", { vendor, name });
}
