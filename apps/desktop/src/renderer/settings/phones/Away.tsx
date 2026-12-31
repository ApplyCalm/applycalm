import { CircleCheck, Unplug } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ChoiceGroup, Icon } from "@applycalm/ui";
import type { Phone, PhonesAway, PhonesView } from "../../../shared/phones.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";

/** Whether the phones reach this computer through ApplyCalm's own server, and what keeps them from
 * it while Phone access is on. */
export function ServerRow({
  away,
  off,
  onTurn,
}: {
  readonly away: PhonesAway;
  /** Phone access is off, so no phone connects at all. */
  readonly off: boolean;
  readonly onTurn: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const says = {
    offNotSaved: t("settings.phones.awayNotSaved"),
    noServer: t("settings.phones.awayNoServer"),
    outdated: t("settings.phones.awayOutdated"),
    replaced: t("settings.phones.awayReplaced"),
    unread: t("settings.phones.awayUnread"),
  };
  const wrong =
    away.choice === "on" ? away.trouble : away.choice === "off" ? undefined : away.choice;
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.phones.away")}
      description={t("settings.phones.awayServer")}
      control={
        <ChoiceGroup<"on" | "off">
          hideLabel
          label={t("settings.phones.away")}
          value={away.choice === "offNotSaved" ? null : away.choice}
          choices={[
            { value: "on", label: t("settings.phones.on") },
            { value: "off", label: t("settings.phones.off") },
          ]}
          onChange={(choice) => onTurn(choice === "on")}
        />
      }
    >
      {wrong === undefined || (off && wrong !== "offNotSaved") ? null : (
        <p role="alert" className="text-small text-danger">
          {says[wrong]}
        </p>
      )}
    </SettingsRow>
  );
}

/** Whether the phones reach this computer over Tailscale, and what that takes. */
export function TailscaleRow({ tailscale, away }: Pick<PhonesView, "tailscale" | "away">) {
  const { t } = useTranslation();
  const howTo =
    away === null ? t("settings.phones.awayOff") : t("settings.phones.tailscaleInstead");
  return (
    <SettingsRow
      heading="h3"
      title={away === null ? t("settings.phones.away") : t("settings.phones.tailscale")}
      description={tailscale ? t("settings.phones.awayOn") : howTo}
      control={
        <span className="flex items-center gap-1 text-small text-ink">
          <Icon
            icon={tailscale ? CircleCheck : Unplug}
            className={tailscale ? "text-success" : "text-ink-muted"}
          />
          {tailscale ? t("settings.phones.tailscaleOn") : t("settings.phones.tailscaleOff")}
        </span>
      }
    />
  );
}

/** Whether a phone can come through the server, or has to be at home once before it can. */
export function PhoneAway({ away }: Pick<Phone, "away">) {
  const { t } = useTranslation();
  if (away === null) return null;
  return (
    <p className="text-small text-ink-muted">
      {away ? t("settings.phones.awayReady") : t("settings.phones.awayNotYet")}
    </p>
  );
}
