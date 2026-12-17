import type { CodexSignInLinkResult, CodexSignInPage } from "../../../shared/settings-info.ts";
import type { ProviderNotice } from "./ProviderDetail.tsx";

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
  let show: Show | undefined;
  const closePage = () => {
    closed = true;
    hasPage = false;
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
      if (closed || method !== "chatgpt" || account !== event.account) return;
      hasPage = true;
      notice = event.opened ? "signingInHint" : "signInPageNotOpened";
      show?.(notice, hasPage);
    },
    answer: (result: CodexSignInLinkResult) => {
      if (!hasPage) return;
      if (result === "ended") return closePage();
      notice = LINK_NOTICES[result];
      show?.(notice, hasPage);
    },
    closePage,
  };
}
