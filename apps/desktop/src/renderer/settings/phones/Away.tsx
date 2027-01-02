import { Circle, CircleCheck, Unplug } from "lucide-react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button, ChoiceGroup, Icon } from "@applycalm/ui";
import type { Phone, PhonesAway, PhonesView } from "../../../shared/phones.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { addedAgain } from "./tailscale-steps.ts";

/** Whether the phones reach this computer through ApplyCalm's own server, and what keeps them from
 * it while Phone access is on. */
export function ServerRow({
  away,
  old,
  off,
  onTurn,
}: {
  readonly away: PhonesAway;
  /** `away` was so when it was last read, and may not be now. */
  readonly old: boolean;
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
          value={old || away.choice === "offNotSaved" ? null : away.choice}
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

/** What is known of each phone's way over Tailscale. Only one that came has the tick. `settled` are
 * the old entries among all the phones, of which these may be a part. */
export function PhoneWays({
  phones,
  settled,
}: Pick<PhonesView, "phones"> & { readonly settled: ReadonlySet<string> }) {
  const { t } = useTranslation();
  const says = {
    came: t("settings.phones.overCame"),
    kept: t("settings.phones.overKept"),
    notYet: t("settings.phones.overNotYet"),
    addAgain: t("settings.phones.overAddAgain"),
  };
  if (phones.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2 text-small">
      {phones.map(({ id, name, tailscale }) => (
        <li key={id} className="flex items-start gap-2">
          <Icon
            icon={tailscale === "came" ? CircleCheck : Circle}
            className={`mt-0.5 ${tailscale === "came" ? "text-success" : "text-ink-muted"}`}
          />
          <div className="flex min-w-0 flex-col items-start">
            <bdi className="wrap-anywhere text-ink">{name}</bdi>
            <span className="text-pretty text-ink-muted">
              {settled.has(id) ? t("settings.phones.overAddedAgain") : says[tailscale]}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

interface TailscaleRowProps {
  readonly view: PhonesView;
  /** The button that opens the guide, which takes the focus back after it. */
  readonly opener: RefObject<HTMLButtonElement | null>;
  readonly onGuide: () => void;
}

/** Whether Tailscale is on at this computer, what is known of each phone, and the guide to it. */
export function TailscaleRow({ view, opener, onGuide }: TailscaleRowProps) {
  const { t } = useTranslation();
  const { tailscale, away, phones } = view;
  const howTo =
    away === null ? t("settings.phones.awayOff") : t("settings.phones.tailscaleInstead");
  return (
    <SettingsRow
      heading="h3"
      title={away === null ? t("settings.phones.away") : t("settings.phones.tailscale")}
      description={tailscale ? t("settings.phones.awayOn") : howTo}
      control={
        <>
          <span className="flex items-center gap-1 text-small text-ink">
            <Icon
              icon={tailscale ? CircleCheck : Unplug}
              className={tailscale ? "text-success" : "text-ink-muted"}
            />
            {tailscale ? t("settings.phones.tailscaleOn") : t("settings.phones.tailscaleOff")}
          </span>
          <Button ref={opener} size="small" onClick={onGuide}>
            {t("settings.phones.guide.open")}
          </Button>
        </>
      }
    >
      {tailscale ? <PhoneWays phones={phones} settled={addedAgain(phones)} /> : null}
    </SettingsRow>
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
