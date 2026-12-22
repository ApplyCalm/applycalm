import { Button, SearchPicker } from "@applycalm/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocale } from "../i18n.ts";
import { pickerWords } from "../picker-words.ts";
import { snoozeHeading, snoozeTimes } from "./snooze-times.ts";

/** Snooze on a record: a list of the days the application may come back on. */
export function SnoozePicker({ onSnooze }: { readonly onSnooze: (until: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  // A record can stay open past midnight, so the days count from when the list opens.
  const [now, setNow] = useState(() => new Date());
  return (
    <SearchPicker
      part="snooze"
      label={t("record.snooze")}
      triggerClass=""
      onOpenChange={(open) => {
        if (open) setNow(new Date());
      }}
      render={<Button kind="plain" size="small" />}
      trigger={t("record.snooze")}
      groups={[
        {
          label: snoozeHeading(t, now, locale),
          selected: null,
          onPick: onSnooze,
          choices: snoozeTimes(t, now, locale).map(({ until, label, day }) => ({
            value: until,
            label,
            note: day,
          })),
        },
      ]}
      words={pickerWords(t)}
      side="bottom"
      align="start"
      popupClass="mt-1 w-64"
    />
  );
}
