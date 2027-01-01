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
import type { Rests } from "@applycalm/core/phone-side/line-rows";

/** When the line tries an account whose agent told no reset. */
function tryWords(t: TFunction, { at, trying }: Rests, now: Parameters<typeof timeOf>[1]): string {
  if (trying === true) return t("needs.limitTry.now");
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
      {limits.map((limit) => (
        <Words
          key={`${limit.at} ${limit.told} ${limit.trying === true}`}
          size="small"
          tone="inkMuted"
        >
          {[
            t("needs.limit"),
            limit.told ? resetWords(t, limit.at, now) : tryWords(t, limit, now),
          ].join(" ")}
        </Words>
      ))}
      <Words size="small" tone="inkMuted">
        {t("needs.keepOpen")}
      </Words>
    </View>
  );
}
