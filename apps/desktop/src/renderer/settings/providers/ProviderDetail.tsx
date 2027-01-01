import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AccountColour, type AccountLook, colourOf } from "../../../shared/account-look.ts";
import type { ProviderOverview } from "../../../shared/providers.ts";
import type { NamedSetup } from "../../../shared/setups.ts";
import { ColourRow } from "./AccountLookRows.tsx";
import { NameRow, RemoveSetupRow } from "./AccountRows.tsx";
import { CliRows } from "./CliRows.tsx";
import { CustomModelsRow } from "./CustomModelsRow.tsx";
import {
  DetailHeader,
  foundWords,
  InstallButtons,
  LocationRow,
  NoticeLine,
  type ProviderNotice,
} from "./DetailParts.tsx";
import { LimitRow } from "./LimitRow.tsx";
import type { PickerAccess } from "./PickerRow.tsx";
import { PiRows } from "./PiRows.tsx";
import type { CheckPhase } from "./provider-status.ts";
import { type ProviderStatus, providerName } from "./provider-words.ts";
import { OpenCodeRows } from "./OpenCodeRows.tsx";
import { RunsRow, type RunsOf } from "./RunsRow.tsx";
import { SettingsRow } from "./SettingsRow.tsx";
import { FolderRow, PathField, ToolSetupRows } from "./ToolSetupRows.tsx";
import { UpdateRow } from "./UpdateRow.tsx";
import { type ToolSetups, useUnreadable } from "./use-tool-setup.ts";
import { useRowsFocus } from "./use-kept-focus.ts";
import type { ToolModels } from "./tool-models.ts";
import type { ToolNews } from "./tool-updates.ts";

/** Which of the provider's setups the page is of, and what the person can change about its look. */
export interface SetupPlace {
  /** The setup the person added, or undefined for the provider's own. */
  readonly account: NamedSetup | undefined;
  readonly look: Pick<AccountLook, "colour"> | undefined;
  /** Whether a colour has another setup to tell this one from. */
  readonly coloured: boolean;
  readonly onColour: (colour: AccountColour | null) => void;
  readonly onRename: (name: string) => void;
  readonly onRemove: () => void;
}

interface ProviderDetailProps extends PickerAccess {
  readonly provider: ProviderOverview;
  readonly place: SetupPlace;
  /** What the person set for the tool itself, such as its path. */
  readonly setups: ToolSetups;
  readonly phase: CheckPhase;
  readonly status: ProviderStatus;
  /** The model of this setup new applications start with. */
  readonly starts: string | undefined;
  readonly slow?: boolean | undefined;
  readonly news?: ToolNews | undefined;
  readonly models: ToolModels;
  /** Counts the checks of every tool, each of which asks this one for its models again. */
  readonly generation?: number | undefined;
  readonly refreshing?: boolean;
  /** Whether a scan runs that any tool has yet to answer. No install starts meanwhile. */
  readonly scanning?: boolean;
  readonly installing: boolean;
  readonly notice: ProviderNotice | undefined;
  readonly onInstall: () => void;
  readonly onCancelInstall: () => void;
  readonly onGuide: () => void;
}

/** The path saved for the page's tool, which for an added setup with none is the provider's own. */
const savedPath = ({ provider, place, setups }: ProviderDetailProps): string | undefined =>
  setups.of(place.account?.id ?? provider.id).path ?? setups.of(provider.id).path;

function statusWords(t: TFunction, props: ProviderDetailProps) {
  const { provider, phase, refreshing } = props;
  // A tool that was missing may be there now, as people come back from installing one.
  if (phase === "checking" || (refreshing && provider.state === "missing"))
    return t("settings.providers.checking");
  if (phase === "failed") return t("settings.providers.checkFailed");
  if (provider.state === "missing" && savedPath(props) !== undefined)
    return t("settings.providers.state.pathMissing", { name: providerName(t, provider.id) });
  return foundWords(t, provider, props.status);
}

function StatusDescription(props: ProviderDetailProps) {
  const { provider, notice, setups, place } = props;
  const { t } = useTranslation();
  const unreadable = useUnreadable(setups, place.account?.id ?? provider.id);
  const name = providerName(t, provider.id);
  const words =
    unreadable && props.phase === "answered" && provider.state === "error"
      ? t("settings.providers.state.valueUnreadable", { name })
      : statusWords(t, props);
  return (
    <div className="flex flex-col gap-1">
      <p className="wrap-anywhere">{words}</p>
      {notice === undefined ? null : <NoticeLine notice={notice} name={name} />}
    </div>
  );
}

// Keep a draft while the same installation is being checked. A new path or version
// can offer different models, even if no check saw the tool disappear.
function useOpenCodeKey(provider: ProviderOverview, phase: CheckPhase) {
  const [last, remember] = useState<string>();
  if (provider.id !== "opencode" || phase !== "answered" || provider.state === "error") return last;
  const key = JSON.stringify([provider.binaryPath, provider.version]);
  if (last !== key) remember(key);
  return key;
}

/** The models of the selected provider, and which of them the agent menu lists. */
function ModelRows(props: ProviderDetailProps & { readonly openCodeKey: string | undefined }) {
  const { provider, phase, models, refreshing, openCodeKey } = props;
  const account = props.place.account?.id;
  const toolKey = account ?? provider.id;
  // Whether the menu lists a provider is chosen on the provider's own page, for all its setups.
  const pickerState = account === undefined ? props.pickerState : undefined;
  const inUse = props.starts !== undefined;
  const runs: RunsOf = (ready, missing, checking) => (
    <RunsRow
      provider={provider.id}
      pickerState={props.pickerState}
      {...{ account, inUse, ready, missing, checking }}
    />
  );
  return provider.id === "pi" ? (
    <PiRows
      key={phase === "answered" && provider.state === "missing" ? `${toolKey} missing` : toolKey}
      toolKey={toolKey}
      read={models.pi}
      pickerState={pickerState}
      installed={provider.state === "found"}
      runs={runs}
    />
  ) : provider.id === "opencode" ? (
    <OpenCodeRows
      key={`${toolKey} ${openCodeKey ?? ""}`}
      toolKey={toolKey}
      refreshing={!!refreshing}
      read={models.openCode}
      ready={props.status === "ready"}
      generation={props.generation}
      pickerState={pickerState}
      available={provider.state === "found"}
      direct={inUse || props.pickerState?.settings.directInPicker === true}
      runs={runs}
    />
  ) : isCliProvider(provider.id) ? (
    <CliRows
      key={toolKey}
      provider={provider.id}
      account={account}
      read={models.cli}
      installed={provider.state === "found"}
      pickerState={pickerState}
      runs={runs}
    />
  ) : null;
}

/** The name of an added setup, and the colour that tells one of several from the others. */
export function LookRows(props: {
  readonly place: Omit<SetupPlace, "onRemove">;
  readonly disabled: boolean;
}) {
  const { account, look, coloured, onRename, onColour } = props.place;
  return (
    <>
      {account === undefined ? null : (
        <NameRow
          key={`${account.id} ${account.name}`}
          account={account}
          onRename={onRename}
          disabled={props.disabled}
        />
      )}
      {coloured ? <ColourRow look={look} onColour={onColour} disabled={props.disabled} /> : null}
    </>
  );
}

/** Install, or the guide of a tool that is there but doesn't answer, which says how to set it up. */
function installControl(props: ProviderDetailProps) {
  const { provider, phase, installing } = props;
  const missing = provider.state === "missing";
  // No install and no guide would change the saved path, which ApplyCalm keeps using.
  const astray = missing && savedPath(props) !== undefined;
  const offered =
    phase === "answered" &&
    !astray &&
    // An installer takes the tool away for a while as it updates it.
    props.news?.replaces !== true &&
    (missing || provider.state === "error");
  // A running install keeps its Cancel through a check, whatever the check finds.
  return installing || offered ? (
    <InstallButtons
      installable={installing || (missing && provider.installable)}
      checking={!!props.refreshing || !!props.scanning}
      installing={installing}
      onInstall={props.onInstall}
      onCancel={props.onCancelInstall}
      onGuide={props.onGuide}
    />
  ) : undefined;
}

/** The selected provider’s status, installation and model settings. */
export function ProviderDetail(props: ProviderDetailProps) {
  const { provider, phase, place } = props;
  const { account } = place;
  const key = account?.id ?? provider.id;
  const openCodeKey = useOpenCodeKey(provider, phase);
  const { t } = useTranslation();
  const rows = useRowsFocus(props.pickerState?.headingRef);
  const { setups, installing: disabled } = props;
  const own = { id: provider.id, account: account?.id, setups, disabled };
  return (
    <>
      <DetailHeader
        id={provider.id}
        account={account?.name}
        colour={colourOf(place.look)}
        version={provider.version}
        status={props.status}
        slow={props.slow}
        headingRef={props.pickerState?.headingRef}
      />
      <div {...rows} className="flex flex-col divide-y divide-line">
        <SettingsRow
          title={t("settings.providers.statusRow")}
          description={<StatusDescription {...props} />}
          control={installControl(props)}
          part="status"
        />
        <UpdateRow key={`${key} update`} id={provider.id} news={props.news} />
        <LookRows place={place} disabled={disabled} />
        <LocationRow provider={provider} follows={setups.of(key).path === undefined}>
          <PathField key={key} {...own} />
        </LocationRow>
        <FolderRow key={`${key} folder`} {...own} />
        <ModelRows {...props} openCodeKey={openCodeKey} />
        <CustomModelsRow key={`${key} models`} {...own} chosen={props.starts} />
        {provider.state === "missing" ? null : (
          <LimitRow provider={provider.id} account={account?.id} />
        )}
        <ToolSetupRows key={`${key} tool`} {...own} />
        {account === undefined ? null : (
          <RemoveSetupRow
            key={`${key} remove`}
            provider={provider.id}
            account={account}
            onRemove={place.onRemove}
            disabled={disabled}
          />
        )}
      </div>
    </>
  );
}
