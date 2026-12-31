import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ModelSource, OpenCodeModels } from "../../../shared/settings.ts";
import { useOpenCodeModels } from "./opencode-models.ts";
import type { ToolKey } from "../../../shared/providers.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { PickerRow, type PickerAccess } from "./PickerRow.tsx";
import { MenuModels } from "./MenuModels.tsx";
import type { RunsOf } from "./RunsRow.tsx";
import { SettingsRow } from "./SettingsRow.tsx";
import type { ToolModels } from "./tool-models.ts";

interface OpenCodeProps extends PickerAccess {
  readonly generation?: number | undefined;
  /** Whether the person uses OpenCode's direct models already, so the page starts on them. */
  readonly direct: boolean;
  readonly runs: RunsOf;
}

type ModelProps = OpenCodeProps & {
  readonly toolKey: ToolKey;
  readonly refreshing: boolean;
  /** What the models of `source` say. */
  readonly read: ToolModels["openCode"];
  readonly source: ModelSource;
  readonly selected: string | undefined;
  readonly select: (id: string) => void;
  /** Goes from the free models to those of an API key. */
  readonly onDirect: () => void;
};

/** What a person knows before they pick a direct model, and which of them the menu lists. */
function DirectModels({
  models,
  checking,
}: {
  readonly models: OpenCodeModels;
  readonly checking: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <SettingsRow
        title={t("settings.providers.openCode.searchTitle")}
        description={t("settings.providers.openCode.search")}
      />
      <SettingsRow
        title={t("settings.providers.openCode.storageTitle")}
        description={t("settings.providers.openCode.storage")}
      />
      <MenuModels source="openCode" models={models} ids checking={checking} />
    </>
  );
}

function Models(props: ModelProps) {
  const { t } = useTranslation();
  const { source, toolKey } = props;
  const { viewOf, retry } = props.read;
  const { catalog, direct } = viewOf(toolKey);
  const checking = props.refreshing || catalog === "checking";
  const list = catalog === "checking" ? direct : catalog === "failed" ? undefined : catalog;
  const available = source === "direct" && !!list?.length;
  const title = t("settings.providers.modelRow");
  const empty =
    source === "free"
      ? t("settings.providers.openCode.empty")
      : t("settings.providers.openCode.signIn");
  const why = catalog === "failed" ? t("settings.providers.openCode.failed") : empty;
  return (
    <>
      {list?.length ? (
        source === "direct" ? (
          <DirectModels models={list} checking={checking} />
        ) : (
          <FreeModels {...props} models={list} checking={checking} />
        )
      ) : checking ? (
        <SettingsRow title={title} description={t("settings.providers.checking")} />
      ) : (
        <SettingsRow
          part="no-models"
          title={title}
          description={why}
          control={
            <Button size="small" onClick={retry}>
              {t("settings.providers.openCode.retry")}
            </Button>
          }
        />
      )}
      {source === "free"
        ? props.runs(false, {
            words: t("settings.providers.openCode.freeWaits"),
            lead: t("settings.providers.openCode.useKey"),
            onLead: props.onDirect,
          })
        : props.runs(available || (checking ? undefined : false), "no-models", checking)}
      {/* It comes after the row that adds it, so nothing moves under a press there. */}
      <PickerRow pickerState={props.pickerState} provider="opencode" available={available} />
    </>
  );
}

/** The free models, which the person can only look at while free runs are paused. */
function FreeModels({
  models,
  selected,
  select,
  checking,
}: Pick<ModelProps, "selected" | "select"> & {
  readonly models: OpenCodeModels;
  readonly checking: boolean;
}) {
  const { t } = useTranslation();
  const title = t("settings.providers.modelRow");
  const model = models.find(({ id }) => id === selected)?.id;
  const said = checking ? (
    t("settings.providers.checking")
  ) : (
    <bdi dir="ltr" className="wrap-anywhere">
      {model}
    </bdi>
  );
  const none = checking
    ? t("settings.providers.checking")
    : t("settings.providers.openCode.chooseModel");
  return (
    <SettingsRow
      title={title}
      description={model === undefined ? undefined : said}
      control={
        <ChoicePicker
          part="opencode-model"
          label={title}
          choices={models.map(({ id, name }) => ({ value: id, label: name, fromCodex: true }))}
          selected={model ?? null}
          onPick={select}
          disabled={checking}
          keepFocus
          {...(model === undefined ? { shown: { value: "", label: none } } : {})}
        />
      }
    />
  );
}

interface SourceRowProps {
  readonly source: ModelSource | undefined;
  readonly onSource: (source: ModelSource) => void;
  readonly disabled: boolean;
  /** Where the row's picker stands, which the keyboard goes to once another control leaves. */
  readonly place: RefObject<HTMLSpanElement | null>;
}

/** Whose models OpenCode runs, with what that costs and who gets the details. */
function SourceRow({ source, onSource, disabled, place }: SourceRowProps) {
  const { t } = useTranslation();
  const title = t("settings.providers.openCode.source");
  const description =
    source === undefined
      ? t("settings.providers.openCode.intro")
      : source === "free"
        ? t("settings.providers.openCode.hold")
        : t("settings.providers.openCode.cost");
  return (
    <SettingsRow
      title={title}
      description={description}
      control={
        <span ref={place} className="contents">
          <ChoicePicker
            part="opencode-source"
            label={title}
            choices={[
              { value: "free", label: t("settings.providers.openCode.free") },
              { value: "direct", label: t("settings.providers.openCode.direct") },
            ]}
            disabled={disabled}
            keepFocus
            selected={source ?? null}
            {...(source
              ? {}
              : { shown: { value: "", label: t("settings.providers.openCode.choose") } })}
            onPick={(value) => {
              if ((value === "free" || value === "direct") && value !== source) onSource(value);
            }}
          />
        </span>
      }
    />
  );
}

export function OpenCodeRows(
  props: OpenCodeProps & {
    /** The setup of OpenCode the page is of. */
    readonly toolKey: ToolKey;
    readonly available: boolean;
    readonly refreshing: boolean;
    /** Whether a direct model is ready, which the page then starts on. */
    readonly ready: boolean;
    /** The direct models. Only this page asks for the free ones. */
    readonly read: ToolModels["openCode"];
  },
) {
  const [source, setSource] = useState<ModelSource | undefined>(
    props.direct ? "direct" : undefined,
  );
  if (source === undefined && props.ready) setSource("direct");
  const free = useOpenCodeModels(
    "free",
    source === "free" ? [props.toolKey] : [],
    props.generation,
  );
  const [selected, select] = useState<string>();
  const place = useRef<HTMLSpanElement>(null);
  const onSource = (next: ModelSource) => {
    setSource(next);
    select(undefined);
  };
  const onDirect = () => {
    onSource("direct");
    place.current?.querySelector("button")?.focus();
  };
  const remove = (
    <PickerRow pickerState={props.pickerState} provider="opencode" available={false} />
  );
  if (!props.available) return remove;
  return (
    <>
      <SourceRow {...{ source, onSource, place }} disabled={props.refreshing} />
      {source ? (
        <Models
          key={source}
          {...props}
          {...{ source, selected, select, onDirect }}
          read={source === "free" ? free : props.read}
        />
      ) : (
        <>
          {/* The source comes first, as it says what a run costs and who gets the details. */}
          {props.runs(false, "opencode-source")}
          {remove}
        </>
      )}
    </>
  );
}
