import { Button } from "@applycalm/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { PhonesView } from "../../../shared/phones.ts";
import { onWindows } from "../../shortcuts.ts";

/** Whether the phones that know the way can come through ApplyCalm's own server now. */
export const isServed = (away: PhonesView["away"]) =>
  away?.choice === "on" && away.trouble === undefined;

/** Why no phone can connect at home though Phone access is on, or what the firewall may ask. */
export function AccessNote({
  access,
  served,
  connected,
  onOtherPort,
}: {
  readonly access: PhonesView["access"];
  readonly served: boolean;
  /** A phone is here, so the firewall lets them in. */
  readonly connected: boolean;
  readonly onOtherPort: () => void;
}): ReactNode {
  const { t } = useTranslation();
  const taken = access.state === "portTaken" || "taken" in access;
  if (access.state === "off" || (access.state === "on" && !taken && connected)) return null;
  if (access.state === "on" && !taken)
    return (
      <p className="text-small text-ink-muted">
        {onWindows() ? t("settings.phones.firewallWindows") : t("settings.phones.firewall")}
      </p>
    );
  const says = {
    offNotSaved: t("settings.phones.offNotSaved"),
    noAddress: served ? t("settings.phones.noAddressServer") : t("settings.phones.noAddress"),
    failed: t("settings.phones.notStarted"),
    portTaken: served ? t("settings.phones.portTakenServer") : t("settings.phones.portTaken"),
    on: served ? t("settings.phones.portTakenPartlyServer") : t("settings.phones.portTakenPartly"),
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-small text-danger">
        {says[access.state]}
      </p>
      {taken ? (
        <>
          <Button size="small" onClick={onOtherPort}>
            {t("settings.phones.otherPort")}
          </Button>
          <p className="text-small text-ink-muted">{t("settings.phones.portTakenHelp")}</p>
        </>
      ) : null}
    </div>
  );
}
