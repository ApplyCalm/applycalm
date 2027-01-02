import { CircleCheck } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ChoiceGroup, ConfirmDialog, Icon } from "@applycalm/ui";
import type { Phone, PhonesBridge, PhonesView } from "../../../shared/phones.ts";
import { dayAndClock, isolated } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { ReadFailed } from "../../ReadFailed.tsx";
import { systemHere } from "../background-words.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { AccessNote, isServed } from "./AccessNote.tsx";
import { AddPhone } from "./AddPhone.tsx";
import { PhoneAway, ServerRow, TailscaleRow } from "./Away.tsx";
import { awakeWords } from "./awake-words.ts";
import { TailscaleGuide } from "./TailscaleGuide.tsx";
import { addedAgain } from "./tailscale-steps.ts";

/** What the section's buttons do: the main process's, or the preview's made-up ones. */
export type PhoneActions = Omit<PhonesBridge, "getPhones" | "onPhonesChanged">;

interface PhonesProps {
  /** The section is the one on show. Settings keeps it alive while another one is. */
  readonly visible: boolean;
  readonly view: PhonesView;
  /** The latest read failed, so `view` is of before it. */
  readonly old: boolean;
  /** The code on show is too old to use. */
  readonly codeEnded: boolean;
  readonly actions: PhoneActions;
  /** Reads the phones again now. */
  readonly look: () => Promise<void>;
}

/** The press that did not work: Off, away from home, Remove by the name of its phone, or any other. */
type Failed = "off" | "away" | "other" | { readonly stays: string };
/** Runs an action of the person's. A phone or a port can fail it. */
type Run = (action: Promise<void>, failed?: Failed) => void;

/** On as saved. After an Off that was not saved, and where it may be another now, it is neither, and
 * the person can press both. */
const chosenOf = ({ state }: PhonesView["access"], old: boolean) =>
  old || state === "offNotSaved" ? null : state === "off" ? "off" : "on";

function AccessRow({
  access,
  old,
  away,
  connected,
  actions,
  run,
}: Pick<PhonesProps, "actions" | "old"> & {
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
          value={chosenOf(access, old)}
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
        otherPort={
          <Button size="small" onClick={() => run(actions.otherPhonePort())}>
            {t("settings.phones.otherPort")}
          </Button>
        }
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
  settled,
  served,
  off,
  onRemove,
}: {
  readonly phone: Phone;
  /** It has to be added again, and a newer entry of its name says that it was. */
  readonly settled: boolean;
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
      {phone.tailscale === "addAgain" ? (
        <p className="text-small text-ink-muted">
          {settled ? t("settings.phones.addedAgain") : t("settings.phones.addAgain")}
        </p>
      ) : null}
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

/** A row for each phone the person allowed, or that there is none. */
function PhoneRows({
  view: { access, away, phones },
  onRemove,
}: Pick<PhonesProps, "view"> & { readonly onRemove: (phone: Phone) => void }) {
  const { t } = useTranslation();
  const served = isServed(away);
  const settled = addedAgain(phones);
  const off = access.state === "off" || access.state === "offNotSaved";
  if (phones.length === 0)
    return <p className="px-4 py-3 text-body text-ink-muted">{t("settings.phones.none")}</p>;
  return phones.map((phone) => (
    <PhoneRow
      key={phone.id}
      settled={settled.has(phone.id)}
      {...{ phone, served, off, onRemove }}
    />
  ));
}

/** The phones the person allowed, each with its Remove, which asks first. */
function YourPhones({
  view,
  stays,
  onRemove,
}: {
  readonly view: PhonesView;
  /** The name of a phone that could not be removed. */
  readonly stays: string | undefined;
  readonly onRemove: (phone: Phone) => void;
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
        <PhoneRows {...{ view }} onRemove={ask} />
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

/** That what shows was read before the latest read failed, with the button that reads it again. */
function MayBeOld({
  old,
  look,
  className = "",
}: Pick<PhonesProps, "old" | "look"> & { readonly className?: string }) {
  const { t } = useTranslation();
  if (!old) return null;
  return <ReadFailed small words={t("settings.phones.old")} again={look} className={className} />;
}

/** Whether phones may connect, how a new one is added, and what lets them connect away from home. */
function AccessSection({
  view,
  old,
  look,
  actions,
  run,
  add,
  guide,
  onGuide,
  after,
}: Pick<PhonesProps, "view" | "old" | "look" | "actions"> & {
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
      <MayBeOld {...{ old, look }} className="px-4 py-3" />
      <AccessRow
        {...{ access, old, away }}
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
          {...{ away, old }}
          off={access.state === "off" || access.state === "offNotSaved"}
          onTurn={(on) => run(actions.turnPhonesAway(on), "away")}
        />
      )}
      <TailscaleRow view={view} opener={guide} onGuide={onGuide} />
    </SettingsSection>
  );
}

/** Settings' Phones: Phone access, adding a phone and the phones allowed (ARCHITECTURE §8). */
export function Phones({ visible, view, old, codeEnded, actions, look }: PhonesProps) {
  const { t } = useTranslation();
  const { access, away, phones, pairing } = view;
  const [failed, setFailed] = useState<Failed | undefined>(undefined);
  const add = useRef<HTMLButtonElement>(null);
  const guide = useRef<HTMLButtonElement>(null);
  const [guided, setGuided] = useState(false);
  if (guided && !visible) setGuided(false);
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
        {...{ view, old, look, actions, run, add, guide }}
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
          {...{ view, look, actions }}
          old={<MayBeOld {...{ old, look }} />}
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
