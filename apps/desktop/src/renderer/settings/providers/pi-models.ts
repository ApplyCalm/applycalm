import { useEffect, useMemo, useState } from "react";
import type { PiModels } from "../../../shared/settings.ts";
import type { EffortRow } from "./codex-traits.ts";

export function piEffortRow(model: PiModels[number], level: string | null | undefined): EffortRow {
  return {
    piDefault: true,
    efforts: ["", ...model.reasoningEfforts],
    selected: level ?? "",
    modelDefault: null,
  };
}

export function usePiModels(enabled: boolean, model?: string, settingsOpen = false) {
  // Settings can replace Pi while the workspace stays mounted behind it.
  const key = useMemo(() => ({ model, settingsOpen }), [model, settingsOpen]);
  const [attempt, retry] = useState(0);
  const request = useMemo(() => ({ enabled, attempt }), [enabled, attempt]);
  const [answer, setAnswer] = useState<{
    request: typeof request;
    key: typeof key;
    models: PiModels | "failed";
  }>();
  const cached =
    answer && answer.key === key && answer.models !== "failed" && answer.models.length > 0;
  useEffect(() => {
    if (!request.enabled || key.settingsOpen || cached) return undefined;
    let current = true;
    const receive = (models: PiModels | "failed") => {
      if (current) setAnswer({ request, key, models });
    };
    void window.applycalm.getPiModels().then(receive, () => receive("failed"));
    return () => {
      current = false;
    };
  }, [request, key, cached]);
  return {
    models:
      cached || (answer?.request === request && answer.key === key)
        ? answer.models
        : ("checking" as const),
    retry: () => retry((count) => count + 1),
  };
}
