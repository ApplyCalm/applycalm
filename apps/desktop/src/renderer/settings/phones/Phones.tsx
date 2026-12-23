import { CircleCheck } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ChoiceGroup, ConfirmDialog, Icon } from "@applycalm/ui";
import type { Phone, PhonesBridge, PhonesView } from "../../../shared/phones.ts";
import { dayAndClock, isolated, year } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { AddPhone } from "./AddPhone.tsx";

/** What the section's buttons do: the main process's, or the preview's made-up ones. */
export type PhoneActions = Omit<PhonesBridge, "getPhones" | "onPhonesChanged">;

interface PhonesProps {
  readonly view: PhonesView;
  /** The code on show is too old to use. */
  readonly codeEnded: boolean;
  readonly actions: PhoneActions;
}

/** Runs an action of the person's. A phone or a port can fail it. */
type Run = (action: Promise<void>) => void;

const onWindows = (): boolean => navigator.platform.startsWith("Win");

/** Why no phone can connect though Phone access is on, or what the firewall may ask. */
function AccessNote({
  access,
  connected,
  onOtherPort,
}: {
  readonly access: PhonesView["access"];
  /** A phone is here, so the firewall lets them in. */
  readonly connected: boolean;
  readonly onOtherPort: () => void;
}): ReactNode {
  const { t } = useTranslation();
  const locale = useLocale();
  const port = "port" in access ? access.port : "taken" in access ? access.taken : undefined;
  if (access.state === "off" || (access.state === "on" && port === undefined && connected))
    return null;
  if (access.state === "on" && port === undefined)
    return (
      <p className="text-small text-ink-muted">
        {onWindows() ? t("settings.phones.firewallWindows") : t("settings.phones.firewall")}
      </p>
    );
  const taken = port === undefined ? "" : year(port, locale);
  const says = {
    offNotSaved: t("settings.phones.offNotSaved"),
    noAddress: t("settings.phones.noAddress"),
    failed: t("settings.phones.notStarted"),
    portTaken: t("settings.phones.portTaken", { port: taken }),
    on: t("settings.phones.portTakenPartly", { port: taken }),
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-small text-danger">
        {says[access.state]}
      </p>
      {port === undefined ? null : (
        <>
          <p className="text-small text-ink-muted">{t("settings.phones.portTakenHelp")}</p>
          <Button size="small" onClick={onOtherPort}>
            {t("settings.phones.otherPort")}
          </Button>
        </>
      )}
    </div>
  );
}

function AccessRow({
  access,
  connected,
  actions,
  run,
}: Pick<PhonesProps, "actions"> & {
  readonly access: PhonesView["access"];
  readonly connected: boolean;
  readonly run: Run;
}) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.phones.access")}
      description={t("settings.phones.accessDescription")}
      control={
        <ChoiceGroup<"on" | "off">
          hideLabel
          label={t("settings.phones.access")}
          value={access.state === "off" ? "off" : "on"}
          choices={[
            { value: "on", label: t("settings.phones.on") },
            { value: "off", label: t("settings.phones.off") },
          ]}
          onChange={(choice) => run(actions.turnPhoneAccess(choice === "on"))}
        />
      }
    >
      <AccessNote
        access={access}
        connected={connected}
        onOtherPort={() => run(actions.otherPhonePort())}
      />
    </SettingsRow>
  );
}

function PhoneRow({ phone, onRemove }: { readonly phone: Phone; readonly onRemove: () => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const when = dayAndClock(new Date(phone.lastSeenAt), locale);
  const here = (
    <span className="flex items-center gap-1 text-ink">
      <Icon icon={CircleCheck} className="text-success" />
      {t("settings.phones.here")}
    </span>
  );
  const name = <bdi className="wrap-anywhere">{phone.name}</bdi>;
  return (
    <SettingsRow
      heading="h3"
      title={name}
      description={phone.here ? here : t("settings.phones.seen", { when })}
      control={
        <Button
          size="small"
          kind="remove"
          aria-label={t("settings.phones.removeNamed", { name: isolated(phone.name) })}
          onClick={onRemove}
        >
          {t("settings.phones.remove")}
        </Button>
      }
    />
  );
}

/** The phones the person allowed, each with its Remove, which asks first. */
function YourPhones({
  phones,
  onRemove,
}: {
  readonly phones: readonly Phone[];
  readonly onRemove: (id: string) => void;
}) {
  const { t } = useTranslation();
  const list = useRef<HTMLDivElement>(null);
  const confirmed = useRef(false);
  const [asked, setAsked] = useState<Phone | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const ask = (phone: Phone) => {
    confirmed.current = false;
    setAsked(phone);
    setOpen(true);
  };
  return (
    // The row of a removed phone takes its button away, so the list holds the focus after it.
    <div ref={list} tabIndex={-1} className="outline-none">
      <SettingsSection title={t("settings.phones.yours")}>
        {phones.length === 0 ? (
          <p className="px-4 py-3 text-body text-ink-muted">{t("settings.phones.none")}</p>
        ) : (
          phones.map((phone) => (
            <PhoneRow key={phone.id} phone={phone} onRemove={() => ask(phone)} />
          ))
        )}
      </SettingsSection>
      {asked === undefined ? null : (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          finalFocus={() => (confirmed.current ? (list.current ?? true) : true)}
          title={t("settings.phones.removeAsk", { name: isolated(asked.name) })}
          confirm={t("settings.phones.remove")}
          cancel={t("settings.phones.keep")}
          onConfirm={() => {
            confirmed.current = true;
            setOpen(false);
            onRemove(asked.id);
          }}
        >
          <p>{t("settings.phones.removeChanges")}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

/** Settings' Phones: Phone access, adding a phone and the phones allowed (ARCHITECTURE §8). */
export function Phones({ view, codeEnded, actions }: PhonesProps) {
  const { t } = useTranslation();
  const { access, phones, pairing } = view;
  const [failed, setFailed] = useState(false);
  const add = useRef<HTMLButtonElement>(null);
  const run: Run = (action) => {
    setFailed(false);
    action.catch(() => setFailed(true));
  };
  const trouble = failed ? (
    <p role="alert" className="px-4 text-small text-danger">
      {t("settings.phones.failed")}
    </p>
  ) : null;
  return (
    <>
      <SettingsSection title={t("settings.phones.section")} after={trouble}>
        <AccessRow
          access={access}
          connected={phones.some(({ here }) => here)}
          actions={actions}
          run={run}
        />
        {access.state === "on" ? (
          <SettingsRow
            heading="h3"
            title={t("settings.phones.add")}
            description={t("settings.phones.addDescription")}
            control={
              <Button ref={add} size="small" onClick={() => run(actions.showPhoneCode())}>
                {t("settings.phones.showCode")}
              </Button>
            }
          />
        ) : null}
      </SettingsSection>
      {access.state === "off" && phones.length === 0 ? null : (
        <YourPhones phones={phones} onRemove={(id) => run(actions.removePhone(id))} />
      )}
      {pairing === null ? null : (
        <AddPhone
          // Each step is a dialog of its own, so its title is read aloud as it comes.
          key={pairing.state}
          pairing={pairing}
          ended={codeEnded}
          failed={failed}
          focusAfter={add}
          onAnswer={(ask, allow) => run(actions.answerPhone({ ask, allow }))}
          onNewCode={() => run(actions.showPhoneCode())}
          onClose={() => run(actions.stopPairing())}
        />
      )}
    </>
  );
}
