// The line at the foot of the sidebar while a newer ApplyCalm is out, as T3 Code's update pill. It
// leads to About, whose buttons bring it.
import { FOCUS, Icon } from "@applycalm/ui";
import { ArrowDownToLine } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { UpdateStep } from "../../shared/app-update.ts";
import { percent } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "./frame-data.ts";
import { ABOUT } from "./use-app-update.ts";

function useWords(step: UpdateStep | undefined): string | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  if (step?.kind === "out") return t("frame.update.out");
  if (step?.kind === "downloading")
    return t("frame.update.downloading", { percent: percent(step.percent / 100, locale) });
  if (step?.kind === "ready") return t("frame.update.ready");
  return step?.kind === "installing" ? t("frame.update.installing") : undefined;
}

export function UpdateLine({ onPick }: { readonly onPick: (() => void) | undefined }) {
  const { base, update } = useFrameData();
  const words = useWords(update?.step);
  if (words === undefined) return null;
  return (
    <a
      href={`${base}${ABOUT}`}
      data-part="update-line"
      onClick={onPick}
      className={`mx-2 mb-1 flex h-8 shrink-0 items-center gap-2 rounded-control px-2 text-small text-ink hover:bg-lit ${FOCUS}`}
    >
      <Icon icon={ArrowDownToLine} className="text-link" />
      <span className="truncate">{words}</span>
    </a>
  );
}
