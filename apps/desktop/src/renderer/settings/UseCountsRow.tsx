import { Button, ChoiceGroup } from "@applycalm/ui";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { choicesOf } from "../../shared/choices.ts";
import type { UseCountsBridge, UseOfDay } from "../../shared/use-counts.ts";
import type { SettingsState } from "../use-settings.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { UseCountsDialog } from "./UseCountsDialog.tsx";

interface UseCountsRowProps extends UseCountsBridge {
  readonly state: SettingsState;
}

/** Whether ApplyCalm's own server gets the counts of each day of use, and what they are. */
export function UseCountsRow({ state, countsToday }: UseCountsRowProps) {
  const { t } = useTranslation();
  const [shown, setShown] = useState<UseOfDay | "failed" | null>();
  const [reading, setReading] = useState(false);
  const [open, setOpen] = useState(false);
  const see = useRef<HTMLButtonElement>(null);
  const on = choicesOf(state.settings).countsUse;
  const read = () => countsToday().then(setShown, () => setShown("failed"));
  const first = useEffectEvent(read);
  useEffect(() => void first(), []);
  const readAgain = () => {
    setReading(true);
    void read().finally(() => setReading(false));
  };
  // Not known yet, or a build that sends none.
  if (shown === undefined || shown === null) return null;
  return (
    <SettingsRow
      heading="h3"
      part="use-counts"
      title={t("settings.counts.label")}
      description={t("settings.counts.about")}
      control={
        <ChoiceGroup<"on" | "off">
          hideLabel
          label={t("settings.counts.label")}
          value={on ? "on" : "off"}
          choices={[
            { value: "on", label: t("settings.counts.on") },
            { value: "off", label: t("settings.counts.off") },
          ]}
          onChange={(choice) => state.choose({ countsUse: choice === "on" })}
        />
      }
    >
      <Button
        ref={see}
        size="small"
        className="self-start"
        onClick={() => {
          readAgain();
          setOpen(true);
        }}
      >
        {t("settings.counts.see")}
      </Button>
      <UseCountsDialog
        shown={shown}
        reading={reading}
        on={on}
        open={open}
        onClose={() => setOpen(false)}
        onAgain={readAgain}
        focusAfter={see}
      />
    </SettingsRow>
  );
}
