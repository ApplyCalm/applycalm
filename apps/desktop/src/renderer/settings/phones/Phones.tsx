import { CircleCheck } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ChoiceGroup, ConfirmDialog, Icon } from "@applycalm/ui";
import type { Phone, PhonesBridge, PhonesView } from "../../../shared/phones.ts";
import { dayAndClock, isolated } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { onWindows } from "../../shortcuts.ts";
import { systemHere } from "../background-words.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { AddPhone } from "./AddPhone.tsx";
import { PhoneAway, ServerRow, TailscaleRow } from "./Away.tsx";
import { awakeWords } from "./awake-words.ts";
import { TailscaleGuide } from "./TailscaleGuide.tsx";

/** What the section's buttons do: the main process's, or the preview's made-up ones. */
export type PhoneActions = Omit<PhonesBridge, "getPhones" | "onPhonesChanged">;

interface PhonesProps {
  readonly view: PhonesView;
  /** The code on show is too old to use. */
  readonly codeEnded: boolean;
  readonly actions: PhoneActions;
  /** Reads the phones again now. */
  readonly look: () => void;
}

/** The press that did not work: Off, away from home, Remove by the name of its phone, or any other. */
type Failed = "off" | "away" | "other" | { readonly stays: string };
/** Runs an action of the person's. A phone or a port can fail it. */
type Run = (action: Promise<void>, failed?: Failed) => void;

/** On as saved. After an Off that was not saved it is neither, and the person can press both. */
const chosenOf = ({ state }: PhonesView["access"]) =>
  state === "offNotSaved" ? null : state === "off" ? "off" : "on";

/** Whether the phones that know the way can come through ApplyCalm's own server now. */
const isServed = (away: PhonesView["away"]) => away?.choice === "on" && away.trouble === undefined;

/** Why no phone can connect at home though Phone access is on, or what the firewall may ask. */
function AccessNote({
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

function AccessRow({
  access,
  away,
  connected,
  actions,
  run,
}: Pick<PhonesProps, "actions"> & {
  readonly access: PhonesView["access"];
  readonly away: PhonesView["away"];
  readonly connected: boolean;
  readonly run: Run;
}) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.phones.access")}
      description={
        away === null
          ? t("settings.phones.accessDescription")
          : t("settings.phones.accessEncrypted")
      }
      control={
        <ChoiceGroup<"on" | "off">
          hideLabel
          label={t("settings.phones.access")}
          value={chosenOf(access)}
          choices={[
            { value: "on", label: t("settings.phones.on") },
            { value: "off", label: t("settings.phones.off") },
          ]}
          onChange={(choice) =>
            run(actions.turnPhoneAccess(choice === "on"), choice === "off" ? "off" : "other")
          }
        />
      }
    >
      <AccessNote
        access={access}
        served={isServed(away)}
        connected={connected}
        onOtherPort={() => run(actions.otherPhonePort())}
      />
      <p className="text-small text-ink-muted">{awakeWords(t, systemHere())}</p>
    </SettingsRow>
  );
}

/** Whether notifications go to a phone whose app is closed, and what keeps them from it. */
function PhoneNotices({ notices, off }: Pick<Phone, "notices"> & { readonly off: boolean }) {
  const { t } = useTranslation();
  if (notices === null) return null;
  const wrong = {
    on: null,
    failing: t("settings.phones.noticesFailing"),
    outdated: t("settings.phones.noticesOutdated"),
  }[notices];
  return (
    <>
      <p className="text-small text-ink-muted">
        {off ? t("settings.phones.noticesOff") : t("settings.phones.noticesOn")}
      </p>
      {off || wrong === null ? null : (
        <p role="alert" className="text-small text-danger">
          {wrong}
        </p>
      )}
    </>
  );
}

function PhoneRow({
  phone,
  served,
  off,
  onRemove,
}: {
  readonly phone: Phone;
  readonly served: boolean;
  /** Phone access is off, so nothing goes to it. */
  readonly off: boolean;
  readonly onRemove: (phone: Phone) => void;
}) {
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
          onClick={() => onRemove(phone)}
        >
          {t("settings.phones.remove")}
        </Button>
      }
    >
      <PhoneAway away={off || !served ? null : phone.away} />
      <PhoneNotices notices={phone.notices} off={off} />
    </SettingsRow>
  );
}

/** Under a section, what did not work there. */
const Trouble = ({ children }: { readonly children: string }) => (
  <p role="alert" className="px-4 text-small text-danger">
    {children}
  </p>
);

/** The phones the person allowed, each with its Remove, which asks first. */
function YourPhones({
  view: { access, away, phones },
  stays,
  onRemove,
}: {
  readonly view: PhonesView;
  /** The name of a phone that could not be removed. */
  readonly stays: string | undefined;
  readonly onRemove: (phone: Phone) => void;
}) {
  const { t } = useTranslation();
  const served = isServed(away);
  const off = access.state === "off" || access.state === "offNotSaved";
  const list = useRef<HTMLDivElement>(null);
  const confirmed = useRef(false);
  const [asked, setAsked] = useState<Phone | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const ask = (phone: Phone) => {
    confirmed.current = false;
    setAsked(phone);
    setOpen(true);
  };
  const trouble =
    stays === undefined ? null : (
      <Trouble>{t("settings.phones.removeFailed", { name: isolated(stays) })}</Trouble>
    );
  return (
    // The row of a removed phone takes its button away, so the list holds the focus after it.
    <div ref={list} tabIndex={-1} className="outline-none">
      <SettingsSection
        title={t("settings.phones.yours")}
        description={t("settings.phones.yoursCan")}
        after={trouble}
      >
        {phones.length === 0 ? (
          <p className="px-4 py-3 text-body text-ink-muted">{t("settings.phones.none")}</p>
        ) : (
          phones.map((phone) => (
            <PhoneRow key={phone.id} phone={phone} served={served} off={off} onRemove={ask} />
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
            onRemove(asked);
          }}
        >
          <p>{t("settings.phones.removeChanges")}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

/** Whether phones may connect, how a new one is added, and what lets them connect away from home. */
function AccessSection({
  view,
  actions,
  run,
  add,
  guide,
  onGuide,
  after,
}: {
  readonly view: PhonesView;
  readonly actions: PhoneActions;
  readonly run: Run;
  readonly add: RefObject<HTMLButtonElement | null>;
  /** The button of the guide to Tailscale. */
  readonly guide: RefObject<HTMLButtonElement | null>;
  readonly onGuide: () => void;
  readonly after: ReactNode;
}) {
  const { t } = useTranslation();
  const { access, away, phones } = view;
  return (
    <SettingsSection
      title={t("settings.phones.section")}
      description={
        away === null ? t("settings.phones.sectionDescription") : t("settings.phones.sectionBoth")
      }
      after={after}
    >
      <AccessRow
        access={access}
        away={away}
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
      {away === null ? null : (
        <ServerRow
          away={away}
          off={access.state === "off" || access.state === "offNotSaved"}
          onTurn={(on) => run(actions.turnPhonesAway(on), "away")}
        />
      )}
      <TailscaleRow view={view} opener={guide} onGuide={onGuide} />
    </SettingsSection>
  );
}

/** Settings' Phones: Phone access, adding a phone and the phones allowed (ARCHITECTURE §8). */
export function Phones({ view, codeEnded, actions, look }: PhonesProps) {
  const { t } = useTranslation();
  const { access, away, phones, pairing } = view;
  const [failed, setFailed] = useState<Failed | undefined>(undefined);
  const add = useRef<HTMLButtonElement>(null);
  const guide = useRef<HTMLButtonElement>(null);
  const [guided, setGuided] = useState(false);
  const run: Run = (action, what = "other") => {
    setFailed(undefined);
    action.catch(() => setFailed(what));
  };
  // The row says why an Off was not saved.
  const inFirst =
    failed === "other" ||
    (failed === "off" && access.state !== "offNotSaved") ||
    (failed === "away" && away?.choice !== "offNotSaved");
  const trouble = inFirst ? <Trouble>{t("settings.phones.failed")}</Trouble> : null;
  return (
    <>
      <AccessSection
        {...{ view, actions, run, add, guide }}
        onGuide={() => {
          setFailed(undefined);
          setGuided(true);
        }}
        after={trouble}
      />
      {access.state === "off" && phones.length === 0 ? null : (
        <YourPhones
          view={view}
          stays={typeof failed === "object" ? failed.stays : undefined}
          onRemove={({ id, name }) => run(actions.removePhone(id), { stays: name })}
        />
      )}
      {/* A phone added from the guide brings the person back to it. */}
      {guided && pairing === null ? (
        <TailscaleGuide
          {...{ view, look, actions, run }}
          failed={failed !== undefined}
          focusAfter={guide}
          onClose={() => setGuided(false)}
        />
      ) : null}
      {pairing === null ? null : (
        <AddPhone
          // Each step is a dialog of its own, so its title is read aloud as it comes.
          key={pairing.state}
          pairing={pairing}
          ended={codeEnded}
          failed={failed === "other"}
          focusAfter={add}
          onAnswer={(ask, allow) => run(actions.answerPhone({ ask, allow }))}
          onNewCode={() => run(actions.showPhoneCode())}
          onClose={() => run(actions.stopPairing())}
        />
      )}
    </>
  );
}
