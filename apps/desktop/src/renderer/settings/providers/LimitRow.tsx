// What a provider told of the account's usage limits, on its page in Settings. ApplyCalm asks no
// one for them, so a tool that tells nothing is shown as that (T3_FEATURES §3).
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AccountLimits } from "../../../shared/limits.ts";
import type { ProviderId } from "../../../shared/providers.ts";
import { useLocale } from "../../i18n.ts";
import { latestReads } from "../../latest.ts";
import { limitWords } from "./limit-words.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";

interface Read {
  readonly heard: readonly AccountLimits[];
  readonly at: Date;
}

/** What the accounts told, once it is read. The preview has none and shows no row. */
const LimitsContext = createContext<Read | "failed" | undefined>(undefined);

async function readLimits(): Promise<Read | "failed"> {
  try {
    return { heard: await window.applycalm.getLimits(), at: new Date() };
  } catch (error) {
    console.error(error);
    return "failed";
  }
}

/** Reads the limits for the rows below it, again whenever an application changed. */
export function HeardLimits({ children }: { readonly children: ReactNode }) {
  const [limits, setLimits] = useState<Read | "failed">();
  useEffect(() => {
    const reads = latestReads(setLimits);
    const load = () => void reads.read(readLimits);
    load();
    const stop = window.applycalm.onJobChanged(load);
    return () => {
      reads.stop();
      stop();
    };
  }, []);
  return <LimitsContext value={limits}>{children}</LimitsContext>;
}

/** The providers whose tools tell of the limits as they work (harness-bridge, usage-limits.ts). */
const TELL: readonly ProviderId[] = ["codex", "claude"];

interface LimitRowProps {
  readonly provider: ProviderId;
  /** The added Codex account the page is of, if it is one's. */
  readonly account?: string | undefined;
}

export function LimitRow({ provider, account }: LimitRowProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const limits = use(LimitsContext);
  if (limits === undefined) return null;
  const name = providerName(t, provider);
  const told = TELL.includes(provider)
    ? t("limits.noneYet", { name })
    : t("limits.untold", { name });
  const words = () => {
    if (limits === "failed") return t("limits.readFailed");
    const { heard, at } = limits;
    const own = heard.find((one) => one.provider === provider && one.account === (account ?? null));
    if (own === undefined) return told;
    return (
      <ul className="flex flex-col gap-0.5">
        {own.windows.map((window) => (
          <li key={window.minutes}>{limitWords(t, window, locale, at)}</li>
        ))}
      </ul>
    );
  };
  return <SettingsRow title={t("limits.title")} part="usage-limits" description={words()} />;
}
