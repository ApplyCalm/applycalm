import { useCallback, useEffect, useMemo, useState } from "react";
import type { ModelSource, OpenCodeModels } from "../../../shared/settings.ts";

type Catalog = OpenCodeModels | "failed" | "checking";

type ReadResult = OpenCodeModels | "failed" | "stale";
let pending: Promise<ReadResult> | undefined;

// OpenCode can read the old connections before the person returns from sign-in.
// Keep the focus listener with the shared read even if the picker closes and reopens.
async function readDirect(): Promise<ReadResult> {
  let stale = false;
  const returned = () => {
    stale = true;
  };
  window.addEventListener("focus", returned);
  try {
    const models = await window.applycalm
      .getOpenCodeModels("direct")
      .catch(() => "failed" as const);
    return stale ? "stale" : models;
  } finally {
    window.removeEventListener("focus", returned);
    pending = undefined;
  }
}

export function useOpenCodeModels(source: ModelSource | undefined) {
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => ({ source, attempt }), [source, attempt]);
  const [answer, setAnswer] = useState<{ request: typeof request; catalog: Catalog }>();
  const [direct, keep] = useState<OpenCodeModels>();
  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);
  useEffect(() => {
    if (!request.source) return undefined;
    let active = true;
    const show = (catalog: ReadResult) => {
      if (!active) return;
      if (catalog === "stale") {
        retry();
        return;
      }
      if (request.source === "direct" && typeof catalog !== "string") keep(catalog);
      setAnswer({ request, catalog });
    };
    if (request.source === "direct") {
      pending ??= readDirect();
      void pending.then(show);
      window.addEventListener("focus", retry);
    } else void window.applycalm.getOpenCodeModels(request.source).then(show, () => show("failed"));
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
