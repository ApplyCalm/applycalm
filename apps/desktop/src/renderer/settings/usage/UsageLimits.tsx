// Every account's limits beside each other, each with the pace that lasts until its reset, as T3
// Code's Limits view. A tool that tells of none is named as that.
import type { AccountLimits } from "../../../shared/limits.ts";
import type { CodexAccount } from "../../../shared/settings.ts";
import { useNowUntil } from "../../use-now-until.ts";
import { heardWords, limitWords, windowsAt } from "../providers/limit-words.ts";
import { elapsedOf, paceOf } from "./figures.ts";
import { UsageBar } from "./UsageBar.tsx";
import { ProviderMark } from "./UsageProviders.tsx";
import { accountWords, type Speak } from "./usage-words.ts";

interface UsageLimitsProps {
  readonly speak: Speak;
  readonly limits: readonly AccountLimits[];
  readonly accounts: readonly CodexAccount[];
}

type Window = AccountLimits["windows"][number];

interface LimitProps {
  readonly speak: Speak;
  readonly window: Window;
  readonly now: Date;
  /** When the tool told of it, where it is not the time of every limit of the account. */
  readonly heard: string | undefined;
}

function Limit({ speak, window, now, heard }: LimitProps) {
  const { t, locale } = speak;
  const elapsed = elapsedOf(window, now);
  const pace = paceOf(window, now);
  const words = {
    ahead: t("usage.pace.ahead"),
    on: t("usage.pace.on"),
    under: t("usage.pace.under"),
  };
  const full = window.usedPercent >= 100;
  return (
    <li className="flex flex-col gap-2">
      <p className="flex flex-wrap justify-between gap-x-4 text-small text-ink">
        <span>{limitWords(t, window, locale, now)}</span>
        {full ? (
          <span className="font-medium">{t("limits.reached")}</span>
        ) : pace === null ? null : (
          <span className="text-ink-muted">{words[pace]}</span>
        )}
      </p>
      <UsageBar
        share={window.usedPercent / 100}
        {...(elapsed === null ? {} : { mark: elapsed / 100 })}
      />
      {heard === undefined ? null : <p className="text-small text-ink-muted">{heard}</p>}
    </li>
  );
}

export function UsageLimits({ speak, limits, accounts }: UsageLimitsProps) {
  const { t, locale } = speak;
  const now = useNowUntil(
    ...limits.flatMap(({ windows }) =>
      windows.map(({ resetsAt }) => (resetsAt === undefined ? undefined : new Date(resetsAt))),
    ),
  );
  const standing = limits
    .map((one) => ({ ...one, windows: windowsAt(one.windows, now) }))
    .filter(({ windows }) => windows.length > 0);
  return (
    <>
      {standing.map(({ provider, account, windows }) => {
        const { all, each } = heardWords(t, windows, locale, now);
        return (
          <section
            key={`${provider} ${account ?? ""}`}
            data-part="usage-limit"
            className="flex flex-col gap-3 px-4 py-3"
          >
            <h3 className="flex items-center gap-2 text-body font-medium text-ink">
              <ProviderMark provider={provider} />
              {accountWords(t, { provider, account }, accounts)}
            </h3>
            <ul className="flex flex-col gap-3">
              {windows.map((window, place) => (
                <Limit
                  key={window.minutes}
                  speak={speak}
                  window={window}
                  now={now}
                  heard={each?.[place]}
                />
              ))}
            </ul>
            {all === undefined ? null : <p className="text-small text-ink-muted">{all}</p>}
          </section>
        );
      })}
      <div className="flex flex-col gap-1 px-4 py-3 text-small text-ink-muted">
        <p>{standing.length === 0 ? t("usage.limits.none") : t("usage.limits.line")}</p>
        <p>{t("usage.limits.who")}</p>
      </div>
    </>
  );
}
