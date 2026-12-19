import { useCallback, useEffect, useMemo, useState } from "react";
import type { ModelSource, OpenCodeModels } from "../../../shared/settings.ts";

type Catalog = OpenCodeModels | "failed" | "checking";

export function useOpenCodeModels(source: ModelSource | undefined) {
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => ({ source, attempt }), [source, attempt]);
  const [answer, setAnswer] = useState<{ request: typeof request; catalog: Catalog }>();
  const [direct, keep] = useState<OpenCodeModels>();
  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);
  useEffect(() => {
    if (!request.source) return undefined;
    let active = true;
    const show = (catalog: Catalog) => {
      if (!active) return;
      if (request.source === "direct" && typeof catalog !== "string") keep(catalog);
      setAnswer({ request, catalog });
    };
    void window.applycalm.getOpenCodeModels(request.source).then(show, () => show("failed"));
    // OpenCode saves the API key in its own terminal, outside ApplyCalm.
    if (request.source === "direct") window.addEventListener("focus", retry);
    return () => {
      active = false;
      window.removeEventListener("focus", retry);
    };
  }, [request, retry]);
  return {
    direct,
    catalog: answer?.request === request ? answer.catalog : ("checking" as const),
    retry,
  };
}
