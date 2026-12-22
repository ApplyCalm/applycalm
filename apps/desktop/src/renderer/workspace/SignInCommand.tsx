import { Button } from "@applycalm/ui";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/** The command a person signs in to a provider's tool with, to run in a terminal. */
export function SignInCommand({ command }: { readonly command: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 rounded-control bg-sunken ps-2">
        {/* An inline bdi, so the command starts where the page's language starts. */}
        <span className="min-w-0 flex-1 wrap-anywhere text-ink">
          <bdi dir="ltr">{command}</bdi>
        </span>
        <Button size="small" icon={state === "copied" ? Check : Copy} onClick={() => void copy()}>
          {state === "copied" ? t("pack.copied") : t("pack.copy")}
        </Button>
      </div>
      {state === "failed" ? (
        <p role="alert" className="text-danger">
          {t("pack.copyFailed")}
        </p>
      ) : null}
    </div>
  );
}
