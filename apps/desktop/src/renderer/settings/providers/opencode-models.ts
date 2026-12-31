import { useCallback, useEffect, useMemo, useState } from "react";
import { accountOfKey, type ToolKey } from "../../../shared/providers.ts";
import type { ModelSource, OpenCodeModels } from "../../../shared/settings.ts";
import { useAndCustom } from "../../custom-models.ts";
import { knownOpenCode, useKnownProviders } from "../../known-providers.ts";

type Catalog = OpenCodeModels | "failed" | "checking";

type ReadResult = OpenCodeModels | "failed";
const pending = new Map<ToolKey, Promise<ReadResult>>();

// A new page can miss a change of account while the old page's check is still running.
async function read(key: ToolKey): Promise<ReadResult> {
  const account = accountOfKey(key);
  const request =
    account === null ? "refreshDirect" : ({ account, read: "refreshDirect" } as const);
  return window.applycalm.getOpenCodeModels(request).catch(() => "failed" as const);
}

// OpenCode can read the old connections before the person returns from sign-in.
// Keep the focus listener with the shared read even if the picker closes and reopens.
async function readDirect(key: ToolKey): Promise<ReadResult> {
  let latest = read(key);
  const returned = () => {
    latest = read(key);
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
    pending.delete(key);
  }
}

/** The read of the setup of `key` that is under way, or a new one. */
function direct(key: ToolKey): Promise<ReadResult> {
  const running = pending.get(key) ?? readDirect(key);
  pending.set(key, running);
  return running;
}

type Catalogs = Partial<Record<ToolKey, { readonly request: object; readonly catalog: Catalog }>>;

/**
 * The models of `source` in the setup of each of `keys`. `generation` counts the checks of every
 * tool, each of which asks for the models again.
 */
export function useOpenCodeModels(source: ModelSource, keys: readonly ToolKey[], generation = 0) {
  const [attempt, setAttempt] = useState(0);
  const ids = keys.join("\n");
  const request = useMemo(
    () => ({ source, ids, attempt, generation }),
    [source, ids, attempt, generation],
  );
  const [answers, setAnswers] = useState<Catalogs>({});
  const [lists, keep] = useState<Partial<Record<ToolKey, OpenCodeModels>>>({});
  const known = useKnownProviders();
  const andCustom = useAndCustom();
  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);
  useEffect(() => {
    let active = true;
    const show = (key: ToolKey, catalog: ReadResult) => {
      if (!active) return;
      if (request.source === "direct") window.addEventListener("focus", retry);
      if (request.source === "direct" && typeof catalog !== "string")
        keep((all) => ({ ...all, [key]: catalog }));
      setAnswers((all) => ({ ...all, [key]: { request, catalog } }));
    };
    for (const key of request.ids.split("\n").filter(Boolean)) {
      const asked =
        request.source === "direct"
          ? direct(key)
          : window.applycalm.getOpenCodeModels(request.source).catch(() => "failed" as const);
      void asked.then((catalog) => show(key, catalog));
    }
    return () => {
      active = false;
      window.removeEventListener("focus", retry);
    };
  }, [request, retry]);
  return {
    viewOf: (key: ToolKey) => {
      const answer = answers[key];
      const last = lists[key] ?? (source === "direct" ? knownOpenCode(known, key) : undefined);
      const catalog = answer?.request === request ? answer.catalog : "checking";
      const listed = last && andCustom(key, last);
      return {
        /** What a menu still lists, also after a check that failed. */
        direct: listed,
        /** What the last check said, which is nothing once it failed. */
        previous: answer?.catalog === "failed" ? undefined : listed,
        // The free models are a list to look at, which no typed model joins.
        catalog:
          source === "free" || typeof catalog === "string" ? catalog : andCustom(key, catalog),
      };
    },
    retry,
  };
}
