import { useEffect, useState } from "react";
import { PROVIDER_IDS, type ProviderId, type ReturnScan } from "../../../shared/providers.ts";
import type { ProviderNotice } from "./ProviderDetail.tsx";
import { type LastAnswers, toolRead } from "./last-answers.ts";
import type { ProvidersRead } from "./provider-status.ts";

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

export interface InstallationChecks {
  readonly read: ProvidersRead;
  readonly generation: number;
}

export function useInstallations(
  { read, generation }: InstallationChecks,
  visible: boolean,
  toolOf: LastAnswers["toolOf"],
) {
  const visit = useWindowReturn(true);
  // An install can start another full check while the first still says "checking".
  const [scan, mark] = useState({ generation, visit });
  if (generation !== scan.generation) mark({ generation, visit });
  const active = generation === scan.generation && visit > scan.visit ? visit : 0;
  const pi = useScan(read, visible, active, "pi");
  const others = useScan(read, visible, active, "others");
  // When each tool had answered as this check began. A tool with a newer answer waits for no other.
  const check = `${generation} ${active}`;
  const answers = () => new Map(PROVIDER_IDS.map((id) => [id, toolOf(id)?.checkedAt ?? ""]));
  const [begun, begin] = useState(() => ({ check, at: answers() }));
  // `begin` counts from the next render only, and a notice may go on this one.
  const since = begun.check === check ? begun : { check, at: answers() };
  if (since !== begun) begin(since);
  return (id: ProviderId) => {
    if (id === "codex") return undefined;
    const latest = id === "pi" ? pi : others;
    const last = toolOf(id);
    const newer = !!last && last.checkedAt !== since.at.get(id);
    const answered = latest.refreshing && newer;
    return {
      read: latest.read,
      refreshing: latest.refreshing && !answered,
      /** Whether this tool's own check has yet to answer, of a return or of them all. */
      asking: !newer && (latest.refreshing || read === "checking"),
      /** Whether any of the tools asked with this one has yet to answer. */
      scanning: latest.refreshing || read === "checking",
      returned: latest.returned || answered,
    };
  };
}

export type Installations = ReturnType<typeof useInstallations>;

export function currentNotices(
  notices: Partial<Record<string, ProviderNotice>>,
  installations: Installations,
  toolOf: LastAnswers["toolOf"],
) {
  let current = notices;
  for (const id of PROVIDER_IDS) {
    const scan = id === "pi" ? undefined : installations(id);
    if (scan === undefined || scan.refreshing) continue;
    const read = toolRead(scan.read, toolOf(id));
    const state =
      typeof read === "string" ? undefined : read.providers.find((tool) => tool.id === id)?.state;
    if (state === undefined) continue;
    const { returned } = scan;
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
