// What a provider told of the account's usage limits, on its page in Settings. ApplyCalm asks no
// one for them, so a tool that tells nothing is shown as that (T3_FEATURES §3).
import { CircleAlert } from "lucide-react";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AccountLimits } from "../../../shared/limits.ts";
import type { ProviderId } from "../../../shared/providers.ts";
import { Icon } from "@applycalm/ui";
import { useLocale } from "../../i18n.ts";
import { latestReads } from "../../latest.ts";
import { useNowUntil } from "../../use-now-until.ts";
import { heardWords, limitWords, windowsAt } from "./limit-words.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";

type Read = readonly AccountLimits[];

type Limits = Read | "failed" | "reading";

/** What the accounts told. The preview has none and shows no row. */
const LimitsContext = createContext<Limits | undefined>(undefined);

async function readLimits(): Promise<Read | "failed"> {
  try {
    return await window.applycalm.getLimits();
  } catch (error) {
    console.error(error);
    return "failed";
  }
}

/** Reads the limits for the rows below it, again as an application or a sign-in changed. */
export function HeardLimits({ children }: { readonly children: ReactNode }) {
  const [limits, setLimits] = useState<Limits>("reading");
  useEffect(() => {
    const reads = latestReads(setLimits);
    const load = () => void reads.read(readLimits);
    load();
    const stops = [window.applycalm.onJobChanged(load), window.applycalm.onLimitsChanged(load)];
    return () => {
      reads.stop();
      for (const stop of stops) stop();
    };
  }, []);
  return <LimitsContext value={limits}>{children}</LimitsContext>;
}

/** The providers whose tools tell of the limits as they work (harness-bridge, usage-limits.ts). */
const TELL: readonly ProviderId[] = ["codex", "claude"];

/** What one account told of its limits, and when, or nothing once each of them has reset. */
function Heard({ own, none }: { readonly own: AccountLimits; readonly none: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const now = useNowUntil(
    ...own.windows.map(({ resetsAt }) => (resetsAt === undefined ? undefined : new Date(resetsAt))),
  );
  const windows = windowsAt(own.windows, now);
  if (windows.length === 0) return none;
  const { all, each } = heardWords(t, windows, locale, now);
  return (
    <>
      <ul className="flex flex-col gap-0.5 text-ink">
        {windows.map((window, place) => (
          <li key={window.minutes} className="flex flex-wrap items-center gap-x-2">
            {window.usedPercent < 100 ? null : (
              <span className="inline-flex items-center gap-2 font-medium">
                <Icon icon={CircleAlert} className="text-attention" />
                {t("limits.reached")}
              </span>
            )}
            <span>{limitWords(t, window, locale, now)}</span>
            {each === undefined ? null : <span className="text-ink-muted">{each[place]}</span>}
          </li>
        ))}
      </ul>
      {all === undefined ? null : <p className="mt-1">{all}</p>}
    </>
  );
}

interface LimitRowProps {
  readonly provider: ProviderId;
  /** The added Codex account the page is of, if it is one's. */
  readonly account?: string | undefined;
}

export function LimitRow({ provider, account }: LimitRowProps) {
  const { t } = useTranslation();
  const limits = use(LimitsContext);
  if (limits === undefined) return null;
  const name = providerName(t, provider);
  const none = TELL.includes(provider)
    ? t("limits.noneYet", { name })
    : t("limits.untold", { name });
  const words = () => {
    // Keeps the row's place, so the rows below it stay where they are as the answer comes.
    if (limits === "reading")
      return (
        <span aria-hidden className="invisible">
          {none}
        </span>
      );
    if (limits === "failed") return t("limits.readFailed");
    const own = limits.find(
      (one) => one.provider === provider && one.account === (account ?? null),
    );
    return own === undefined ? none : <Heard own={own} none={none} />;
  };
  return <SettingsRow title={t("limits.title")} part="usage-limits" description={words()} />;
}
