// The notice of the changes of applications that could not be saved (save-failure.ts).
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { focusBack } from "./focus-after.ts";
import { useFrameData } from "./frame-data.ts";
import type { AskedKind, NamedJob } from "./job-changes.tsx";
import { SaveNotice } from "./SaveNotice.tsx";
import { asksAgain, failureWords } from "./save-failure.ts";

interface JobNoticeProps {
  /** Asks about an application, as its row's menu does. */
  readonly ask: (asked: NamedJob & { kind: AskedKind; anchor: HTMLElement }) => void;
}

/** The last change that failed, and how many others did. Each shows once the one over it is gone. */
export function JobNotice({ ask }: JobNoticeProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { jobFailures } = useFrameData();
  const failed = jobFailures?.failures.at(-1);
  if (jobFailures === undefined || failed === undefined) return null;
  const { key, about, what, tries, trying, again } = failed;
  const words = failureWords(t, failed);
  const more = jobFailures.failures.length - 1;
  const press = (anchor: HTMLElement) => {
    const kind = asksAgain(what);
    if (kind === undefined) void again();
    else ask({ kind, ...about, company: about.company ?? "", anchor });
  };
  return (
    <SaveNotice
      key={key}
      onDismiss={() => jobFailures.set((now) => now.filter((one) => one.key !== key))}
      again={{ onPress: press, trying, tries, giveBack: () => focusBack(failed) }}
    >
      {tries === 0 ? words : t("run.failedAgain", { words })}
      {more === 0 ? null : (
        <span className="ms-2 text-small text-ink-muted">
          {t("notSaved.more", { count: more, changes: count(more, locale) })}
        </span>
      )}
    </SaveNotice>
  );
}
