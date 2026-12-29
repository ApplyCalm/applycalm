import { splitArguments } from "@applycalm/harness-bridge/typed";
import type { TFunction } from "i18next";
import { FolderOpen } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, DraftField } from "@applycalm/ui";
import type { ProviderId } from "../../../shared/providers.ts";
import type { ToolCheck } from "../../../shared/tool-calls.ts";
import { HOME_VARIABLES, PLACE_MAX } from "../../../shared/tool-setup.ts";
import { useLocale } from "../../i18n.ts";
import { latestMoves } from "../../latest.ts";
import { problemWords } from "./add-problem.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";
import {
  keyOfSetup,
  namedSetup,
  type SetupRef,
  type ToolSetups,
  useToolCheck,
} from "./use-tool-setup.ts";
import { VariablesRow } from "./VariablesRow.tsx";

export interface ToolSetupProps extends SetupRef {
  readonly setups: ToolSetups;
  /** Off while a sign-in or an install runs, which uses what is saved now. */
  readonly disabled: boolean;
}

// A quiet button that is off looks sunken, so it does not read as one the person can press.
const OFF = "disabled:bg-sunken disabled:text-ink-muted";

interface PlaceFieldProps extends ToolSetupProps {
  readonly field: "path" | "home";
  readonly label: string;
  readonly quietLabel?: boolean;
  readonly description?: string;
  readonly placeholder?: string | undefined;
  readonly error: string | undefined;
}

interface Place extends Omit<PlaceFieldProps, "label" | "error"> {
  readonly longest: string;
}

/** Keeps the place the person types or picks, or says why it could not. */
function usePlace({ id, account, setups, field, longest }: Place) {
  const value = setups.of(keyOfSetup({ id, account }))[field] ?? "";
  // What a press of Browse came to. The field still holds what was there before.
  const [pickedLong, setPickedLong] = useState(false);
  const [noWindow, setNoWindow] = useState(false);
  const [moves] = useState(latestMoves);
  // Another value, as after Reset Codex, leaves nothing to say of the one that was picked.
  const [over, setOver] = useState(value);
  if (over !== value) {
    setOver(value);
    setPickedLong(false);
  }
  const keep = (path: string) =>
    setups.change({ ...namedSetup({ id, account }), [field]: path.trim() });
  const onBrowse = async () => {
    setNoWindow(false);
    let picked;
    try {
      picked = await setups.browse(field === "path" ? "file" : "folder");
    } catch (error: unknown) {
      // The person sees that no window opened. The cause goes to the developer console.
      console.error(error);
      return setNoWindow(true);
    }
    if (picked === undefined) return;
    const leads = moves.begin();
    const kept = await keep(picked);
    if (leads()) setPickedLong(kept === "tooLong");
  };
  const onType = () => {
    moves.shown();
    setPickedLong(false);
    setNoWindow(false);
  };
  const onCommit = async (typed: string) => {
    const kept = await keep(typed);
    return kept === "tooLong" ? longest : kept === "saved";
  };
  return { value, pickedLong, noWindow, onCommit, onBrowse, onType };
}

/** A file or folder the person types or picks. It is kept as they leave the field. */
function PlaceField({ id, account, setups, disabled, field, error, ...words }: PlaceFieldProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const longest = problemWords(t, "tooLong", locale);
  const place = usePlace({ id, account, setups, disabled, field, longest });
  // The draft of Add provider takes what Browse picks, and Add waits for a shorter one.
  const holdsLong = place.value.length > PLACE_MAX;
  const browseName =
    field === "path"
      ? t("settings.providers.own.browseBinary")
      : t("settings.providers.own.browseFolder");
  const said = [
    ...(place.pickedLong ? [longest] : []),
    ...(place.noWindow ? [problemWords(t, "noWindow", locale)] : []),
  ];
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <DraftField
        {...words}
        error={holdsLong ? longest : error}
        alerts={holdsLong}
        onType={place.onType}
        name={`${id}-${field}`}
        value={place.value}
        onCommit={place.onCommit}
        maxLength={PLACE_MAX}
        disabled={disabled}
        beside={
          <Button
            icon={FolderOpen}
            disabled={disabled}
            className={OFF}
            aria-label={browseName}
            onClick={() => void place.onBrowse()}
          >
            {t("settings.providers.browsePath")}
          </Button>
        }
      />
      {said.map((line) => (
        <p key={line} role="alert" className="text-small text-danger">
          {line}
        </p>
      ))}
    </div>
  );
}

function pathFault(t: TFunction, check: ToolCheck): string | undefined {
  if (check.path === undefined) return undefined;
  return check.path === "noFile"
    ? t("settings.providers.own.noFile")
    : t("settings.providers.own.notRunnable");
}

function homeFault(t: TFunction, check: ToolCheck): string | undefined {
  if (check.home === undefined) return undefined;
  if (check.home === "notWhole") return t("settings.providers.own.notWhole");
  return check.home === "noFolder"
    ? t("settings.providers.noFolder")
    : t("settings.providers.own.notFolder");
}

/** Where the provider's tool is, over the one ApplyCalm finds by itself. */
export function PathField(props: ToolSetupProps) {
  const { t } = useTranslation();
  const check = useToolCheck(props.setups, keyOfSetup(props));
  const name = providerName(t, props.id);
  return (
    <PlaceField
      {...props}
      field="path"
      label={t("settings.providers.pathLabel")}
      description={
        props.account
          ? t("settings.providers.pathHelpAdded", { name })
          : t("settings.providers.pathHelp", { name })
      }
      error={typeof check === "object" ? pathFault(t, check) : undefined}
    />
  );
}

/** The folder a tool uses while the field is empty, as T3 Code's example in it. */
function usualFolder(t: TFunction, id: ProviderId): string | undefined {
  const folders: Partial<Record<ProviderId, string>> = {
    codex: t("settings.providers.own.usualFolder.codex"),
    claude: t("settings.providers.own.usualFolder.claude"),
    grok: t("settings.providers.own.usualFolder.grok"),
    opencode: t("settings.providers.own.usualFolder.opencode"),
  };
  return folders[id];
}

/** The tool's own folder, beside where the tool is, so nobody takes it for another account's. */
export function FolderRow(props: ToolSetupProps & { readonly help?: string | undefined }) {
  const { id } = props;
  const { t } = useTranslation();
  const check = useToolCheck(props.setups, keyOfSetup(props));
  const variable = HOME_VARIABLES[id];
  if (variable === undefined) return null;
  const title = t("settings.providers.homeRow");
  const name = providerName(t, id);
  // ApplyCalm makes the folder of an added Codex account that names none.
  const made = id === "codex" && !!props.account;
  const help = made
    ? t("settings.providers.accountHomeHelp")
    : id === "opencode"
      ? t("settings.providers.own.homeInside", { name, variable })
      : t("settings.providers.own.homeHelp", { name, variable });
  return (
    <SettingsRow title={title} description={props.help ?? help} part="tool-home">
      <PlaceField
        {...props}
        field="home"
        label={title}
        quietLabel
        placeholder={made ? undefined : usualFolder(t, id)}
        error={typeof check === "object" ? homeFault(t, check) : undefined}
      />
    </SettingsRow>
  );
}

function ArgumentsRow(props: ToolSetupProps) {
  const { id, setups, disabled } = props;
  const { t } = useTranslation();
  const title = t("settings.providers.own.argsRow");
  const example = id === "claude" ? t("settings.providers.own.argsExample") : undefined;
  return (
    <SettingsRow
      title={title}
      description={t("settings.providers.own.argsHelp", { name: providerName(t, id) })}
      part="tool-arguments"
    >
      <DraftField
        label={title}
        quietLabel
        name={`${id}-arguments`}
        value={setups.of(keyOfSetup(props)).args ?? ""}
        placeholder={example}
        faultOf={(line) =>
          splitArguments(line) === null ? t("settings.providers.own.openQuote") : undefined
        }
        onCommit={async (args) => (await setups.change({ ...namedSetup(props), args })) === "saved"}
        maxLength={8192}
        disabled={disabled}
      />
    </SettingsRow>
  );
}

/**
 * How ApplyCalm starts the provider's tool: its launch arguments and variables, as T3 Code's
 * provider settings. Each reaches the tool as typed, and the last line says so.
 */
export function ToolSetupRows(props: ToolSetupProps) {
  const { id, setups } = props;
  const { t } = useTranslation();
  const found = useToolCheck(setups, keyOfSetup(props));
  const check = typeof found === "object" ? found : undefined;
  return (
    <>
      <ArgumentsRow {...props} />
      <VariablesRow {...props} check={check} />
      <div className="flex flex-col gap-1 px-4 py-3 text-small text-ink" data-part="tool-own">
        <p>{t("settings.providers.own.asTyped", { name: providerName(t, id) })}</p>
        {found === "failed" ? (
          <p role="alert" className="text-danger">
            {t("settings.providers.own.checkFailed")}
          </p>
        ) : null}
      </div>
    </>
  );
}
