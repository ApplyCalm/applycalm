// What happened so far on an application of another computer, the latest first.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { useTranslation } from "react-i18next";
import { clockOrDay } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useNowToday } from "../use-now-until.ts";
import { CARD } from "../workspace/Cards.tsx";
import { pastWord } from "./past-words.ts";

export function OtherHistory({ past }: { readonly past: NonNullable<PhoneJob["history"]> }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const now = useNowToday();
  const known = past.toReversed().flatMap(({ what, at, about }) => {
    const words = pastWord(t, what);
    return words === undefined ? [] : [{ key: `${at} ${what}`, words, at, about }];
  });
  if (known.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-heading font-medium">{t("other.history")}</h3>
      <ul className={`flex flex-col gap-2 ${CARD}`}>
        {known.map(({ key, words, at, about }) => (
          <li key={key} className="flex items-baseline gap-3 text-small">
            <div className="min-w-0 flex-1 wrap-anywhere">
              <p>{words}</p>
              {about === undefined ? null : (
                <p className="text-ink-muted">
                  <bdi>{about}</bdi>
                </p>
              )}
            </div>
            <time dateTime={at} className="shrink-0 text-ink-muted">
              {clockOrDay(new Date(at), now, locale)}
            </time>
          </li>
        ))}
      </ul>
    </section>
  );
}
