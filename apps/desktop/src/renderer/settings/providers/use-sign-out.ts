import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { CodexSignOutResult } from "../../../shared/settings-info.ts";
import type { ProviderNotice } from "./ProviderDetail.tsx";
import type { CodexView } from "./provider-status.ts";

type Notices = Partial<Record<string, ProviderNotice>>;

// The window owns the operation even if the person leaves Settings and comes back.
interface Pending {
  readonly account: string | null;
  readonly sharing: readonly string[];
  readonly answer: ReturnType<typeof signOut>;
}
let pending: Pending | undefined;

async function signOut(
  account: string | null,
  defaultId?: string,
): Promise<{ view?: CodexView; notice?: ProviderNotice }> {
  const result = await window.applycalm
    .signOutCodex(account, defaultId)
    .catch((): CodexSignOutResult => ({ kind: "failed" }));
  if (result.kind === "busy") return { notice: "signOutBusy" };
  if (result.kind === "failed") {
    const view = result.overview;
    if (!view) return { notice: "signOutFailed" };
    // The reply can be lost after Codex removes the login.
    return view.state === "signedOut" || (view.state === "ready" && view.accountKind === null)
      ? { view }
      : { view, notice: "signOutFailed" };
  }
  return { view: result.overview };
}

export function useSignOut(
  show: (account: string | null, view: CodexView) => void,
  setNotices: Dispatch<SetStateAction<Notices>>,
) {
  const [active, setActive] = useState(() => pending);
  useEffect(() => {
    if (!active) return undefined;
    let listening = true;
    const finish = async () => {
      const { view, notice } = await active.answer;
      if (!listening) return;
      if (view !== undefined) show(active.account, view);
      setNotices((current) => {
        const next = { ...current };
        const key = active.account ?? "codex";
        if (notice) next[key] = notice;
        else {
          delete next[key];
          for (const other of active.sharing) delete next[other];
        }
        return next;
      });
      setActive(undefined);
    };
    void finish();
    return () => {
      listening = false;
    };
  }, [active, show, setNotices]);
  const onSignOut = (account: string | null, sharing: readonly string[], defaultId?: string) => {
    if (pending) return;
    const next = { account, sharing, answer: signOut(account, defaultId) };
    pending = next;
    void next.answer.finally(() => {
      if (pending === next) pending = undefined;
    });
    setActive(next);
  };
  return { onSignOut, signingOut: active ? (active.account ?? "codex") : undefined };
}
