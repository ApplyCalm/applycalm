import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ChoiceGroup } from "@applycalm/ui";
import {
  OUTSIDE_AN_HOUR,
  type OutsideAgentsBridge,
  type OutsideAgentsView,
} from "../../../shared/outside-agents.ts";
import { count } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { ConnectRows, RevokeRow } from "./ConnectRows.tsx";

/** What the section's buttons do: the main process's, or the preview's made-up ones. */
export type OutsideActions = Pick<
  OutsideAgentsBridge,
  "turnOutsideAgents" | "otherOutsidePort" | "revokeOutsideKey"
>;

interface OutsideAgentsProps {
  readonly view: OutsideAgentsView;
  readonly actions: OutsideActions;
}

/** What the person chose last, also where it was not saved. */
const chosenOf = (view: OutsideAgentsView) => {
  if (view.state === "revokeNotSaved") return view.chosen ? "on" : "off";
  return view.state === "off" || view.state === "offNotSaved" ? "off" : "on";
};

/** The Off that was not saved comes first, as pressing it again also tries to delete the key. */
const notesOf = (view: OutsideAgentsView) =>
  view.state === "revokeNotSaved" && view.offNotSaved === true
    ? (["offNotSaved", view.state] as const)
    : [view.state];

interface AccessProps {
  readonly view: OutsideAgentsView;
  /** A press is still on its way. */
  readonly busy: boolean;
  readonly onTurn: (on: boolean) => void;
  readonly onOtherPort: () => void;
}

/** Why no agent can connect though the person let them, or why an Off may not last. */
function AccessNote({
  state,
  busy,
  onTurn,
  onOtherPort,
}: Omit<AccessProps, "view"> & Pick<OutsideAgentsView, "state">): ReactNode {
  const { t } = useTranslation();
  if (state === "off" || state === "on") return null;
  const says = {
    offNotSaved: t("settings.outside.offNotSaved"),
    portTaken: t("settings.outside.portTaken"),
    failed: t("settings.outside.notStarted"),
    revokeNotSaved: t("settings.outside.revokeNotSaved"),
  };
  const taken = state === "portTaken";
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-small text-pretty text-danger">
        {says[state]}
      </p>
      {taken ? (
        <div className="flex flex-col gap-1 text-small text-pretty text-ink-muted">
          <p>{t("settings.outside.portTakenHelp")}</p>
          <p>{t("settings.outside.portTakenUnknown")}</p>
        </div>
      ) : null}
      {state === "revokeNotSaved" ? null : (
        <div className="flex flex-wrap gap-2">
          <Button size="small" disabled={busy} onClick={() => onTurn(state !== "offNotSaved")}>
            {t("settings.outside.tryAgain")}
          </Button>
          {taken ? (
            <Button size="small" disabled={busy} onClick={onOtherPort}>
              {t("settings.outside.otherPort")}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function AccessRow({ view, ...props }: AccessProps) {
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
          onChange={(choice) => props.onTurn(choice === "on")}
        />
      }
    >
      {notesOf(view).map((state) => (
        <AccessNote key={state} state={state} {...props} />
      ))}
      <p className="text-small text-ink-muted">
        {t("settings.outside.limits", { number: count(OUTSIDE_AN_HOUR, locale) })}
      </p>
    </SettingsRow>
  );
}

/** Runs the person's presses, and says of the last one whether it goes on, failed or revoked. */
function usePresses() {
  const [last, setLast] = useState<"busy" | "failed" | "revoked">();
  const presses = useRef(0);
  const run = (action: Promise<void>, came?: "revoked") => {
    const mine = (presses.current += 1);
    const end = (how: typeof last) => {
      if (mine === presses.current) setLast(how);
    };
    setLast("busy");
    action.then(
      () => end(came),
      () => end("failed"),
    );
  };
  return { last, run };
}

/** Settings' Outside agents: whether they may suggest jobs, and how one connects. */
export function OutsideAgents({ view, actions }: OutsideAgentsProps) {
  const { t } = useTranslation();
  const { last, run } = usePresses();
  const key = view.state === "on" ? view.key : undefined;
  const [revokedKey, setRevokedKey] = useState<string>();
  const onRevoke = () => {
    setRevokedKey(key);
    run(actions.revokeOutsideKey(), "revoked");
  };
  // The new key is read after the press ended, and Copy holds the old one until then.
  const revoked = last === "revoked" && key !== revokedKey;
  // The row says why an Off or a Revoke was not saved.
  const said = view.state === "offNotSaved" || view.state === "revokeNotSaved";
  const trouble =
    last === "failed" && !said ? (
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
      <AccessRow
        view={view}
        busy={last === "busy"}
        onTurn={(on) => run(actions.turnOutsideAgents(on))}
        onOtherPort={() => run(actions.otherOutsidePort())}
      />
      {view.state === "on" ? (
        <ConnectRows view={view} revoked={revoked} onRevoke={onRevoke} />
      ) : null}
      {view.state === "failed" ? (
        <RevokeRow description={t("settings.outside.keyFailed")} onRevoke={onRevoke} />
      ) : null}
      {view.state === "revokeNotSaved" ? (
        <RevokeRow description={t("settings.outside.revokeAgain")} onRevoke={onRevoke} />
      ) : null}
    </SettingsSection>
  );
}
