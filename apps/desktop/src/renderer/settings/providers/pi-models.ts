import { useEffect, useMemo, useState } from "react";
import type { PiModels } from "../../../shared/settings.ts";
import type { EffortRow } from "./codex-traits.ts";
import type { ProvidersRead } from "./ProvidersSection.tsx";

export function piEffortRow(model: PiModels[number], level: string | null | undefined): EffortRow {
  return {
    piDefault: true,
    efforts: ["", ...model.reasoningEfforts],
    selected: level ?? "",
    modelDefault: null,
  };
}

export function usePiReturn(watching: boolean) {
  const [visit, start] = useState(0);
  useEffect(() => {
    if (!watching) return undefined;
    const returned = () => start((last) => last + 1);
    window.addEventListener("focus", returned);
    return () => window.removeEventListener("focus", returned);
  }, [watching]);
  return visit;
}

export function usePiOverview(read: ProvidersRead, visible: boolean) {
  const visit = usePiReturn(true);
  const checking = read === "checking";
  // A full scan supersedes returns before it started. A return during that scan wins.
  const [scan, mark] = useState({ checking, visit });
  if (checking !== scan.checking) mark({ checking, visit: checking ? visit : scan.visit });
  const active = visit > scan.visit ? visit : 0;
  const [answer, keep] = useState<{ request: number; read: ProvidersRead }>();
  const pending = visible && active > 0 && answer?.request !== active;
  useEffect(() => {
    if (!pending) return undefined;
    let current = true;
    const receive = (result: ProvidersRead) => {
      if (current) keep({ request: active, read: result });
    };
    void window.applycalm.getProviders("pi").then(receive, () => receive("failed"));
    return () => {
      current = false;
    };
  }, [active, pending]);
  const previous = answer && answer.request > scan.visit ? answer.read : read;
  return { read: previous, refreshing: pending };
}

export function usePiModels(enabled: boolean, model?: string, paused = false, visit = 0) {
  // Settings can replace Pi while the workspace stays mounted behind it.
  const key = useMemo(() => ({ model, paused, visit }), [model, paused, visit]);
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
    previous: answer?.models !== "failed" ? answer?.models : undefined,
    models:
      cached || (answer?.request === request && answer.key === key)
        ? answer.models
        : ("checking" as const),
    retry: () => retry((count) => count + 1),
  };
}
