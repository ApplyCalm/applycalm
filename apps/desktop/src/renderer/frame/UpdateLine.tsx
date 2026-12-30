// The line at the foot of the sidebar while a newer ApplyCalm is out, as T3 Code's update pill. It
// leads to About, whose buttons bring it.
import { FOCUS, Icon } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { ArrowDownToLine, CircleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { UpdateStep } from "../../shared/app-update.ts";
import { percent } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "./frame-data.ts";
import { ABOUT } from "./use-app-update.ts";

/** What waits for a press of the person, or undefined. */
function waitsIn(t: TFunction, step: UpdateStep | undefined): string | undefined {
  if (step?.kind === "ready") return t("frame.update.ready");
  if (step?.kind !== "out") return undefined;
  if (step.failed === "download") return t("frame.update.downloadFailed");
  return step.failed === "install" ? t("frame.update.installFailed") : t("frame.update.out");
}

/** What the button of a hidden sidebar says of the update. */
export function useUpdateWaits(): string | undefined {
  const { t } = useTranslation();
  return waitsIn(t, useFrameData().update?.step);
}

function wordsOf(t: TFunction, step: UpdateStep | undefined): string | undefined {
  if (step?.kind === "downloading") return t("frame.update.downloading");
  return step?.kind === "installing" ? t("frame.update.installing") : waitsIn(t, step);
}

export function UpdateLine({ onPick }: { readonly onPick: (() => void) | undefined }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { base, update } = useFrameData();
  const step = update?.step;
  const words = wordsOf(t, step);
  if (words === undefined) return null;
  const failed = step?.kind === "out" && step.failed !== undefined;
  return (
    <a
      href={`${base}${ABOUT}`}
      data-part="update-line"
      onClick={onPick}
      className={`mx-2 mb-1 flex h-8 shrink-0 items-center gap-2 rounded-control px-2 text-small text-ink hover:bg-lit ${FOCUS}`}
    >
      <Icon
        icon={failed ? CircleAlert : ArrowDownToLine}
        className={failed ? "text-attention" : "text-link"}
      />
      <span className="truncate">{words}</span>
      {step?.kind === "downloading" ? (
        <span className="ms-auto shrink-0 text-ink-muted tabular-nums">
          {percent(step.percent / 100, locale)}
        </span>
      ) : null}
    </a>
  );
}
