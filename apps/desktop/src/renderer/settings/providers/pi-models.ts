import { useEffect, useMemo, useState } from "react";
import type { PiModels } from "../../../shared/settings.ts";
import { knownPi, useKnownProviders } from "../../known-providers.ts";

export function usePiModels(enabled: boolean, model?: string, paused = false, visit = 0) {
  // Settings can replace Pi while the workspace stays mounted behind it.
  const key = useMemo(() => ({ model, paused, visit }), [model, paused, visit]);
  const [attempt, retry] = useState(0);
  const last = knownPi(useKnownProviders());
  const request = useMemo(() => ({ enabled, attempt }), [enabled, attempt]);
  const [answer, setAnswer] = useState<{
    request: typeof request;
    key: typeof key;
    models: PiModels | "failed";
  }>();
  const cached =
    answer && answer.key === key && answer.models !== "failed" && answer.models.length > 0;
  useEffect(() => {
    if (!request.enabled || key.paused || cached) return undefined;
    let current = true;
    const receive = (models: PiModels | "failed") => {
      if (current) setAnswer({ request, key, models });
    };
    void window.applycalm.getPiModels("refresh").then(receive, () => receive("failed"));
    return () => {
      current = false;
    };
  }, [request, key, cached]);
  return {
    previous: answer === undefined ? last : answer.models === "failed" ? undefined : answer.models,
    models:
      cached || (answer?.request === request && answer.key === key)
        ? answer.models
        : ("checking" as const),
    retry: () => retry((count) => count + 1),
  };
}
