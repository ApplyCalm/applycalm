// Over the message box while the agent does not answer Stop, as T3 Code's banner says it over its
// composer (ThreadActivityBanners.tsx). Force stop itself stands where Stop stood.
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";

export function StopNotice({ shown }: { readonly shown: boolean }) {
  const { t } = useTranslation();
  // The region is there before its words, so a screen reader says them when they come.
  return (
    <div role="status" data-part="ignores-stop" className={shown ? NOTICE : "sr-only"}>
      {shown ? (
        <>
          <Icon icon={TriangleAlert} className="mt-0.5 text-attention" />
          <div className="min-w-0 flex-1 text-pretty">
            <p className="font-medium text-ink">{t("composer.ignoresStop")}</p>
            <p>{t("composer.ignoresStopHelp")}</p>
          </div>
        </>
      ) : null}
    </div>
  );
}

const NOTICE =
  "mx-4 mb-2 flex items-start gap-2 rounded-control border border-line-strong px-3 py-2 text-small text-ink-muted";
