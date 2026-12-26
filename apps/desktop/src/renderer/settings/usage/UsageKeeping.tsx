// How long the counts stay on this computer, and the button that deletes them.
import { Button, ChoiceGroup, ConfirmDialog } from "@applycalm/ui";
import { useState } from "react";
import { type KeptDays, USAGE_KEPT_DAYS } from "../../../shared/usage.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { keptWords, shortens } from "./kept.ts";
import type { Speak } from "./usage-words.ts";
import type { UsageActions } from "./use-usage.ts";

interface UsageKeepingProps {
  readonly speak: Speak;
  readonly keptDays: KeptDays;
  readonly actions: Pick<UsageActions, "keepUsageFor" | "clearUsage">;
}

type Change = (what: () => Promise<void>) => Promise<void>;

interface PartProps extends UsageKeepingProps {
  /** Makes a change, and says so when it could not be saved. */
  readonly change: Change;
}

/** How long the counts are kept. A shorter time deletes some, so it asks before it holds. */
function KeepFor({ speak: { t, locale }, keptDays, actions, change }: PartProps) {
  const [asks, setAsks] = useState(false);
  const [asked, setAsked] = useState(keptDays);
  const time = keptWords(t, asked, locale);
  const keep = (days: KeptDays) => void change(() => actions.keepUsageFor(days));
  const choose = (days: KeptDays) => {
    if (shortens(keptDays, days)) {
      setAsked(days);
      setAsks(true);
    } else keep(days);
  };
  return (
    <SettingsRow
      heading="h3"
      title={t("usage.keeping.label")}
      description={t("usage.keeping.shorter")}
      control={
        <>
          <ChoiceGroup
            hideLabel
            label={t("usage.keeping.label")}
            value={String(keptDays)}
            choices={USAGE_KEPT_DAYS.map((days) => ({
              value: String(days),
              label: keptWords(t, days, locale),
            }))}
            onChange={(chosen) => {
              const days = USAGE_KEPT_DAYS.find((one) => String(one) === chosen);
              if (days !== undefined) choose(days);
            }}
          />
          <ConfirmDialog
            open={asks}
            onOpenChange={setAsks}
            title={t("usage.keeping.shorterAsk", { time })}
            confirm={t("usage.keeping.shorterConfirm")}
            cancel={t("usage.keeping.cancel")}
            onConfirm={() => {
              setAsks(false);
              keep(asked);
            }}
          >
            {t("usage.keeping.shorterWhat", { time })}
          </ConfirmDialog>
        </>
      }
    />
  );
}

/** The button that deletes the counts, once the person has said so twice. */
function ClearCounts({ speak: { t }, actions, change }: PartProps) {
  const [asks, setAsks] = useState(false);
  return (
    <SettingsRow
      heading="h3"
      title={t("usage.keeping.clearTitle")}
      description={t("usage.keeping.clearDescription")}
      control={
        <>
          <Button kind="remove" size="small" onClick={() => setAsks(true)}>
            {t("usage.keeping.clear")}
          </Button>
          <ConfirmDialog
            open={asks}
            onOpenChange={setAsks}
            title={t("usage.keeping.clearAsk")}
            confirm={t("usage.keeping.clearConfirm")}
            cancel={t("usage.keeping.cancel")}
            onConfirm={() => {
              setAsks(false);
              void change(actions.clearUsage);
            }}
          >
            {t("usage.keeping.clearWhat")}
          </ConfirmDialog>
        </>
      }
    />
  );
}

export function UsageKeeping(props: UsageKeepingProps) {
  const { t } = props.speak;
  const [failed, setFailed] = useState(false);
  const change: Change = async (what) => {
    setFailed(false);
    try {
      await what();
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };
  return (
    <SettingsSection
      title={t("usage.keeping.title")}
      description={t("usage.keeping.description")}
      after={
        failed ? (
          <p role="alert" className="px-4 text-small text-danger">
            {t("usage.notSaved")}
          </p>
        ) : null
      }
    >
      <KeepFor {...props} change={change} />
      <ClearCounts {...props} change={change} />
    </SettingsSection>
  );
}
