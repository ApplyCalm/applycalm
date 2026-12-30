// Which usage limits applications of the waiting line wait for, and when the line goes on. The
// desktop's sidebar says the same over its line.
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Words } from "../parts/Words.tsx";
import { useLanguage } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { useDayNow } from "../use.ts";
import { resetWords, timeOf } from "./finds/look-words.ts";
import type { Rests } from "./line-rows.ts";

/** When the line tries an account whose agent told no reset. */
function tryWords(t: TFunction, at: string, now: Parameters<typeof timeOf>[1]): string {
  const { date, time } = timeOf(at, now);
  return date === undefined
    ? t("needs.limitTry.today", { time })
    : t("needs.limitTry.on", { date, time });
}

export function LimitNote({ limits }: { readonly limits: readonly Rests[] }) {
  const { t } = useTranslation();
  const now = { now: useDayNow(), language: useLanguage() };
  return (
    <View style={{ gap: SPACE.s }}>
      {limits.map(({ at, told }) => (
        <Words key={`${at} ${told}`} size="small" tone="inkMuted">
          {[t("needs.limit"), told ? resetWords(t, at, now) : tryWords(t, at, now)].join(" ")}
        </Words>
      ))}
      <Words size="small" tone="inkMuted">
        {t("needs.keepOpen")}
      </Words>
    </View>
  );
}
