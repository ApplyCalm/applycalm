import { useCallback, useEffect, useMemo, useState } from "react";
import type { ModelSource, OpenCodeModels } from "../../../shared/settings.ts";
import { knownOpenCode, useKnownProviders } from "../../known-providers.ts";

type Catalog = OpenCodeModels | "failed" | "checking";

type ReadResult = OpenCodeModels | "failed";
let pending: Promise<ReadResult> | undefined;

// A new page can miss a change of account while the old page's check is still running.
const read = () =>
  window.applycalm.getOpenCodeModels("refreshDirect").catch(() => "failed" as const);

// OpenCode can read the old connections before the person returns from sign-in.
// Keep the focus listener with the shared read even if the picker closes and reopens.
async function readDirect(): Promise<ReadResult> {
  let latest = read();
  const returned = () => {
    latest = read();
  };
  window.addEventListener("focus", returned);
  try {
    while (true) {
      const current = latest;
      const models = await current;
      if (current === latest) return models;
    }
  } finally {
    window.removeEventListener("focus", returned);
    pending = undefined;
  }
}

/** `generation` counts the checks of every tool, each of which asks for the models again. */
export function useOpenCodeModels(source: ModelSource | undefined, generation = 0) {
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => ({ source, attempt, generation }), [source, attempt, generation]);
  const [answer, setAnswer] = useState<{ request: typeof request; catalog: Catalog }>();
  const [direct, keep] = useState<OpenCodeModels>();
  const last = knownOpenCode(useKnownProviders());
  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);
  useEffect(() => {
    if (!request.source) return undefined;
    let active = true;
    const show = (catalog: ReadResult) => {
      if (!active) return;
      if (request.source === "direct") window.addEventListener("focus", retry);
      if (request.source === "direct" && typeof catalog !== "string") keep(catalog);
      setAnswer({ request, catalog });
    };
    if (request.source === "direct") {
      pending ??= readDirect();
      void pending.then(show);
    } else void window.applycalm.getOpenCodeModels(request.source).then(show, () => show("failed"));
    return () => {
      active = false;
      window.removeEventListener("focus", retry);
    };
  }, [request, retry]);
  return {
    direct: direct ?? (source === "direct" ? last : undefined),
    catalog: answer?.request === request ? answer.catalog : ("checking" as const),
    retry,
  };
}
