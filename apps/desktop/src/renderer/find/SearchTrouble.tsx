// Why a web search for pages did not start, with the way on.
import { Button, Icon, IconButton } from "@applycalm/ui";
import { CircleAlert, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { lookHash } from "./find-route.ts";
import type { WebSearch } from "./use-web-search.ts";

export function SearchTrouble({ web }: { readonly web: WebSearch }) {
  const { t } = useTranslation();
  const { trouble, dismiss } = web;
  if (trouble === undefined) return null;
  const words = {
    failed: t("findPages.failed"),
    noWords: t("findPages.noWords"),
    agentChanged: t("findPages.agentChanged"),
    busy: t("findPages.busy"),
  };
  return (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-card border border-line bg-raised px-4 py-3"
    >
      <Icon icon={CircleAlert} className="text-attention" />
      <p className="min-w-0 flex-1 text-body">{words[trouble.kind]}</p>
      {trouble.kind === "busy" ? (
        <Button
          size="small"
          onClick={() => {
            dismiss();
            location.hash = lookHash(trouble.search);
          }}
        >
          {t("findPages.busyOpen")}
        </Button>
      ) : null}
      <IconButton icon={X} name={t("findJobs.here.dismiss")} onClick={dismiss} />
    </div>
  );
}
