import { Button, SearchPicker } from "@applycalm/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { longDay } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { pickerWords } from "../picker-words.ts";
import { FollowUpMark } from "./FollowUpMark.tsx";
import {
  followUpDate,
  followUpDays,
  followUpHeading,
  laterDay,
  laterWords,
} from "./follow-up-days.ts";

export interface FollowUpActions {
  /** The day of the reminder, or undefined for none. */
  readonly day: string | undefined;
  readonly due: boolean;
  /** Sets the reminder's day, or removes the reminder with null. */
  readonly onSet: (day: string | null) => void;
}

/** The list of the days a reminder may come on, which opens from the button named `words`. */
function DayPicker({ words, day, onSet }: { readonly words: string } & FollowUpActions) {
  const { t } = useTranslation();
  const locale = useLocale();
  // A record can stay open past midnight, so the days count from when the list opens.
  const [now, setNow] = useState(() => new Date());
  return (
    <SearchPicker
      part="follow-up-day"
      label={words}
      triggerClass=""
      onOpenChange={(open) => {
        if (open) setNow(new Date());
      }}
      render={<Button kind="plain" size="small" />}
      trigger={words}
      groups={[
        {
          label: followUpHeading(t, now, locale),
          selected: day ?? null,
          onPick: onSet,
          choices: followUpDays(t, now, locale),
        },
      ]}
      words={pickerWords(t)}
      side="bottom"
      align="start"
      popupClass="mt-1 w-64"
    />
  );
}

/**
 * The follow-up reminder on the record of an application that is Applied: its day, which the person
 * changes or removes, and once it comes due, Mark followed up and a few days more. Any other
 * application shows nothing here.
 */
export function FollowUp({ actions }: { readonly actions: FollowUpActions | undefined }) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (actions === undefined) return null;
  const { day, due, onSet } = actions;
  const later = () => onSet(laterDay(new Date()));
  return (
    <div
      role="group"
      aria-label={t("followUp.name")}
      data-part="follow-up"
      className="flex flex-wrap items-center gap-x-3 gap-y-2"
    >
      {day === undefined ? null : due ? (
        <FollowUpMark size="text-small" />
      ) : (
        <span className="text-small text-ink-muted">
          {t("followUp.on", { day: longDay(followUpDate(day), locale) })}
        </span>
      )}
      {/* Alone on its line, the button's words start where the header's other lines do. */}
      <div className={`flex flex-wrap items-center gap-2 ${day === undefined ? "-ms-2" : ""}`}>
        {due ? (
          <>
            <Button kind="plain" size="small" onClick={() => onSet(null)}>
              {t("followUp.done")}
            </Button>
            <Button kind="plain" size="small" onClick={later}>
              {laterWords(t, locale)}
            </Button>
          </>
        ) : null}
        <DayPicker
          {...actions}
          words={day === undefined ? t("followUp.set") : t("followUp.change")}
        />
        {day === undefined || due ? null : (
          <Button kind="plain" size="small" onClick={() => onSet(null)}>
            {t("followUp.remove")}
          </Button>
        )}
      </div>
    </div>
  );
}
