import { Check, Copy } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ChoiceGroup, ConfirmDialog } from "@applycalm/ui";
import {
  OUTSIDE_AN_HOUR,
  type OutsideAgentsBridge,
  type OutsideAgentsView,
} from "../../../shared/outside-agents.ts";
import { count } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { connectText, type OutsideOn } from "./connect-text.ts";

/** What the section's buttons do: the main process's, or the preview's made-up ones. */
export type OutsideActions = Pick<
  OutsideAgentsBridge,
  "turnOutsideAgents" | "otherOutsidePort" | "revokeOutsideKey"
>;

interface OutsideAgentsProps {
  readonly view: OutsideAgentsView;
  readonly actions: OutsideActions;
}

/** Runs a press of the person's, whose failure the section says. */
type Run = (action: Promise<void>) => void;

/** On as saved. After an Off that was not saved it is neither, and the person can press both. */
const chosenOf = (view: OutsideAgentsView) => {
  if (view.state === "offNotSaved") return null;
  const on = view.state === "revokeNotSaved" ? view.chosen : view.state !== "off";
  return on ? "on" : "off";
};

/** Why no agent can connect though the person let them. */
function AccessNote({
  state,
  onOtherPort,
}: {
  readonly state: OutsideAgentsView["state"];
  readonly onOtherPort: () => void;
}): ReactNode {
  const { t } = useTranslation();
  if (state === "off" || state === "on") return null;
  const says = {
    offNotSaved: t("settings.outside.offNotSaved"),
    portTaken: t("settings.outside.portTaken"),
    failed: t("settings.outside.notStarted"),
    revokeNotSaved: t("settings.outside.revokeNotSaved"),
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-small text-danger">
        {says[state]}
      </p>
      {state === "portTaken" ? (
        <>
          <Button size="small" onClick={onOtherPort}>
            {t("settings.outside.otherPort")}
          </Button>
          <p className="text-small text-ink-muted">{t("settings.outside.portTakenHelp")}</p>
        </>
      ) : null}
    </div>
  );
}

function AccessRow({ view, actions, run }: OutsideAgentsProps & { readonly run: Run }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.outside.access")}
      description={t("settings.outside.accessDescription")}
      control={
        <ChoiceGroup<"on" | "off">
          hideLabel
          label={t("settings.outside.access")}
          value={chosenOf(view)}
          choices={[
            { value: "on", label: t("settings.outside.on") },
            { value: "off", label: t("settings.outside.off") },
          ]}
          onChange={(choice) => run(actions.turnOutsideAgents(choice === "on"))}
        />
      }
    >
      <AccessNote state={view.state} onOtherPort={() => run(actions.otherOutsidePort())} />
      <p className="text-small text-ink-muted">
        {t("settings.outside.limits", { number: count(OUTSIDE_AN_HOUR, locale) })}
      </p>
    </SettingsRow>
  );
}

interface CopyButtonProps {
  readonly text: string;
  readonly words: string;
  /** The button's name where several say the same word. */
  readonly name?: string;
}

/** Copies `text`, and says so on the button, or what to do when the clipboard refused it. */
function useCopy({ text, words, name }: CopyButtonProps) {
  const { t } = useTranslation();
  const [came, setCame] = useState<{ readonly text: string; readonly copied: boolean }>();
  // What the button said holds for the text it copied, which Revoke and another port change.
  const how = came?.text === text ? came : undefined;
  const copy = () =>
    void window.applycalm.copyText(text).then(
      () => setCame({ text, copied: true }),
      () => setCame({ text, copied: false }),
    );
  const copied = how?.copied === true;
  const button = (
    <Button
      size="small"
      icon={copied ? Check : Copy}
      aria-label={copied ? undefined : name}
      onClick={copy}
    >
      {copied ? t("pack.copied") : words}
    </Button>
  );
  return { button, failed: how?.copied === false };
}

/** Text of the endpoint's own, which reads left to right in both languages. */
const Code = ({ children, part }: { readonly children: string; readonly part: string }) => (
  <p
    dir="ltr"
    data-part={part}
    className="rounded-control bg-sunken px-3 py-2 text-small wrap-anywhere whitespace-pre-wrap select-all"
  >
    {children}
  </p>
);

const CopyFailed = () => {
  const { t } = useTranslation();
  return (
    <p role="alert" className="text-small text-danger">
      {t("settings.outside.copyFailed")}
    </p>
  );
};

function ConnectRow({ view }: { readonly view: OutsideOn }) {
  const { t } = useTranslation();
  const text = connectText(t, view);
  const { button, failed } = useCopy({ text, words: t("settings.outside.copyText") });
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.outside.connect")}
      description={t("settings.outside.connectDescription")}
      control={button}
    >
      {failed ? (
        <>
          <CopyFailed />
          <Code part="outside-text">{text}</Code>
        </>
      ) : null}
    </SettingsRow>
  );
}

function AddressRow({ address }: { readonly address: string }) {
  const { t } = useTranslation();
  const { button, failed } = useCopy({
    text: address,
    words: t("settings.outside.copy"),
    name: t("settings.outside.copyAddress"),
  });
  return (
    <SettingsRow heading="h3" title={t("settings.outside.address")} control={button}>
      <Code part="outside-address">{address}</Code>
      {failed ? <CopyFailed /> : null}
    </SettingsRow>
  );
}

function KeyRow({ value, onRevoke }: { readonly value: string; readonly onRevoke: () => void }) {
  const { t } = useTranslation();
  const { button, failed } = useCopy({
    text: value,
    words: t("settings.outside.copy"),
    name: t("settings.outside.copyKey"),
  });
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.outside.key")}
      description={t("settings.outside.keyDescription")}
      control={
        <>
          {button}
          <RevokeButton onRevoke={onRevoke} />
        </>
      }
    >
      <Code part="outside-key">{value}</Code>
      {failed ? <CopyFailed /> : null}
    </SettingsRow>
  );
}

/** Asks first, as every agent the person connected has to be connected again after it. */
function RevokeButton({ onRevoke }: { readonly onRevoke: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="small" kind="remove" onClick={() => setOpen(true)}>
        {t("settings.outside.revoke")}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("settings.outside.revokeAsk")}
        confirm={t("settings.outside.revoke")}
        cancel={t("settings.outside.keep")}
        onConfirm={() => {
          setOpen(false);
          onRevoke();
        }}
      >
        <p>{t("settings.outside.revokeChanges")}</p>
      </ConfirmDialog>
    </>
  );
}

/** Settings' Outside agents: whether they may suggest jobs, and how one connects. */
export function OutsideAgents({ view, actions }: OutsideAgentsProps) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const presses = useRef(0);
  const run: Run = (action) => {
    const mine = (presses.current += 1);
    setFailed(false);
    action.catch(() => {
      if (mine === presses.current) setFailed(true);
    });
  };
  const revoke = () => run(actions.revokeOutsideKey());
  // The row says why an Off or a Revoke was not saved.
  const said = view.state === "offNotSaved" || view.state === "revokeNotSaved";
  const trouble =
    failed && !said ? (
      <p role="alert" className="px-4 text-small text-danger">
        {t("settings.outside.failed")}
      </p>
    ) : null;
  return (
    <SettingsSection
      title={t("settings.outside.section")}
      description={t("settings.outside.sectionDescription")}
      after={trouble}
    >
      <AccessRow view={view} actions={actions} run={run} />
      {view.state === "on" ? (
        <>
          <ConnectRow view={view} />
          <AddressRow address={view.address} />
          <KeyRow value={view.key} onRevoke={revoke} />
        </>
      ) : null}
      {view.state === "failed" || view.state === "revokeNotSaved" ? (
        <SettingsRow
          heading="h3"
          title={t("settings.outside.key")}
          description={
            view.state === "failed"
              ? t("settings.outside.keyFailed")
              : t("settings.outside.revokeAgain")
          }
          control={<RevokeButton onRevoke={revoke} />}
        />
      ) : null}
    </SettingsSection>
  );
}
