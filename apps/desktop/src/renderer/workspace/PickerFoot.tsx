import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { SpeedRow } from "../settings/providers/codex-traits.ts";
import { type PickPart, SpeedSegments } from "./AgentTraits.tsx";
import { PickerNotice } from "./PickerNotice.tsx";
import type { usePickResult } from "./pending-picks.ts";

type FootProps = Parameters<typeof PickerNotice>[0] & {
  /** The speeds of the picked model, or null when it has one speed, so no choice shows. */
  readonly speed: SpeedRow | null;
  readonly failed: ReturnType<typeof usePickResult>["failed"];
  readonly onPick: PickPart;
  readonly onClose: () => void;
};

/**
 * The picker's foot: the speed, what a pick applies to, and Done. A pick is kept as it is made, so
 * Done only closes, for the person who would look for a way to finish.
 */
export function PickerFoot({ speed, failed, onPick, onClose, ...notice }: FootProps) {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-line bg-sunken p-2">
      <PickerNotice {...notice} />
      {failed ? (
        <p role="alert" className="px-2 text-small text-danger">
          {failed === "gone" ? t("composer.pickGone") : t("settings.saveFailed")}
        </p>
      ) : null}
      {/* One row for both, so the picker is as tall for a model with one speed. */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          {speed === null ? null : <SpeedSegments row={speed} onPick={onPick} />}
        </div>
        <Button kind="main" size="small" onClick={onClose}>
          {t("composer.pickDone")}
        </Button>
      </div>
    </div>
  );
}
