import type { CodexSignInLinkResult, CodexSignInPage } from "../../../shared/settings-info.ts";
import type { ProviderNotice } from "./ProviderDetail.tsx";
import { signInTurns } from "./sign-in-turns.ts";

type Show = (notice: ProviderNotice, hasPage: boolean) => void;

const LINK_NOTICES: Record<Exclude<CodexSignInLinkResult, "ended">, ProviderNotice> = {
  opened: "signingInHint",
  notOpened: "signInPageNotOpened",
  copied: "signInLinkCopied",
  notCopied: "signInLinkNotCopied",
};

// Codex can offer its page while Settings is closed. The link itself stays in main.
export function signInProgress(account: string | null, method: "chatgpt" | "apiKey") {
  let notice: ProviderNotice = method === "chatgpt" ? "signingInHint" : "signingInKeyHint";
  let hasPage = false;
  let closed = false;
  let finished = false;
  let show: Show | undefined;
  const presses = signInTurns();
  const turn = presses.begin(account ?? "codex");
  const closePage = (next: ProviderNotice) => {
    if (finished) return;
    turn.end();
    closed = true;
    hasPage = false;
    notice = next;
    show?.(notice, hasPage);
  };
  const answer = (result: CodexSignInLinkResult) => {
    if (!hasPage) return;
    if (result === "ended") return closePage("signInChecking");
    notice = LINK_NOTICES[result];
    show?.(notice, hasPage);
  };
  return {
    watch: (listener: Show) => {
      show = listener;
      listener(notice, hasPage);
      return () => {
        if (show === listener) show = undefined;
      };
    },
    page: (event: CodexSignInPage) => {
      if (closed || account !== event.account) return;
      if (event.opened === null) return closePage("signInChecking");
      if (method !== "chatgpt") return;
      hasPage = true;
      notice = event.opened ? "signingInHint" : "signInPageNotOpened";
      show?.(notice, hasPage);
    },
    answer,
    request: async (asked: Promise<CodexSignInLinkResult>, failed: "notOpened" | "notCopied") => {
      const heard = presses.press();
      const result = await asked.catch(() => failed);
      if (heard() !== undefined) answer(result);
    },
    closePage: () => closePage("signInCancelling"),
    finish: (result: ProviderNotice) => {
      closePage(result);
      finished = true;
    },
  };
}
