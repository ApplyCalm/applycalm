import { useEffect, useState } from "react";
import type { ProviderId, ReturnScan } from "../../../shared/providers.ts";
import type { ProviderNotice } from "./ProviderDetail.tsx";
import type { ProvidersRead } from "./ProvidersSection.tsx";

export function useWindowReturn(watching: boolean) {
  const [visit, start] = useState(0);
  useEffect(() => {
    if (!watching) return undefined;
    const returned = () => start((last) => last + 1);
    window.addEventListener("focus", returned);
    return () => window.removeEventListener("focus", returned);
  }, [watching]);
  return visit;
}

function useScan(read: ProvidersRead, visible: boolean, active: number, scope: ReturnScan) {
  const [answer, keep] = useState<{ request: number; read: ProvidersRead }>();
  if (!active && answer) keep(undefined);
  const pending = visible && active > 0 && answer?.request !== active;
  useEffect(() => {
    if (!pending) return undefined;
    let current = true;
    const receive = (result: ProvidersRead) => {
      if (current) keep({ request: active, read: result });
    };
    void window.applycalm.getProviders(scope).then(receive, () => receive("failed"));
    return () => {
      current = false;
    };
  }, [active, pending, scope]);
  const returned = active ? answer : undefined;
  return { read: returned?.read ?? read, refreshing: pending, returned: !!returned };
}

export function useInstallations(read: ProvidersRead, visible: boolean, generation: number) {
  const visit = useWindowReturn(true);
  // An install can start another full check while the first still says "checking".
  const [scan, mark] = useState({ generation, visit });
  if (generation !== scan.generation) mark({ generation, visit });
  const active = generation === scan.generation && visit > scan.visit ? visit : 0;
  const pi = useScan(read, visible, active, "pi");
  const others = useScan(read, visible, active, "others");
  const installations = (id: ProviderId) =>
    id === "codex" ? undefined : id === "pi" ? pi : others;
  return { installations, others };
}

export function currentNotices(
  notices: Partial<Record<string, ProviderNotice>>,
  { read, refreshing, returned }: ReturnType<typeof useScan>,
) {
  if (typeof read === "string" || refreshing) return notices;
  let current = notices;
  for (const { id, state } of read.providers) {
    if (id === "codex" || id === "pi") continue;
    const notice = notices[id];
    // A cancelled installer can leave a working tool. Announce Cancel until the next visit.
    const obsolete =
      state === "found"
        ? notice === "installFailed" || (returned && notice === "installCancelled")
        : notice === "installed";
    if (obsolete) {
      if (current === notices) current = { ...notices };
      delete current[id];
    }
  }
  return current;
}
