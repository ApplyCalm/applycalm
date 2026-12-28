// The card a page gets before ApplyCalm reads it for a CV (ARCHITECTURE §7, step 1). Only the person
// knows whose page it is, so they say so, and read who gets its text.
import { Button, Icon } from "@applycalm/ui";
import { CircleAlert, FileSearch } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { PartRead } from "../../shared/cv-build.ts";
import type { ShownAgent, StartsWith } from "../../shared/shown-agent.ts";
import { shownAgentOf } from "../../shared/shown-agent.ts";
import { recipientOf } from "../find/recipient.ts";
import { isolated } from "../format.ts";

export type AsksWhose = Extract<PartRead, { readonly kind: "ask" }>;

interface OwnPageCardProps {
  readonly asks: AsksWhose;
  readonly agent: StartsWith;
  readonly onYes: (to: ShownAgent) => void;
  readonly onNo: () => void;
}

/** Who gets the text, by the company or, where ApplyCalm can't tell it, by the account. */
function useGoesTo(agent: StartsWith): string {
  const { t } = useTranslation();
  const { name, vendor, byAccount } = recipientOf(t, agent);
  if (vendor !== undefined) return t("cvBuild.card.vendor", { vendor, name });
  return byAccount ? t("cvBuild.card.account", { name }) : t("cvBuild.card.settings", { name });
}

export function OwnPageCard({ asks, agent, onYes, onNo }: OwnPageCardProps) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  const goesTo = useGoesTo(agent);
  // It answers a press in the pane, so the keys go to it and back there.
  useEffect(() => {
    heading.current?.focus();
    return () => document.querySelector<HTMLElement>("[data-part=read-page]")?.focus();
  }, []);
  return (
    <section
      data-part="own-page-card"
      aria-labelledby="own-page"
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key === "Escape") onNo();
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <h2
          ref={heading}
          id="own-page"
          tabIndex={-1}
          className="text-heading font-medium wrap-anywhere outline-none"
        >
          {t("cvBuild.card.title", { site: isolated(asks.site) })}
        </h2>
        <div className="flex flex-col gap-1 rounded-card border border-line bg-raised p-3">
          {asks.title === "" ? null : (
            <p dir="auto" className="line-clamp-2 text-body font-medium wrap-anywhere">
              {asks.title}
            </p>
          )}
          <p
            dir="ltr"
            title={asks.address}
            className="line-clamp-2 text-small text-ink-muted wrap-anywhere"
          >
            {asks.address}
          </p>
        </div>
        <p className="text-body">{t("cvBuild.card.reads")}</p>
        <p className="text-body">{[goesTo, t("cvBuild.card.others")].join(" ")}</p>
        <p className="flex items-start gap-2 text-body">
          <Icon icon={CircleAlert} className="mt-0.5 text-attention" />
          <span className="min-w-0 flex-1">{t("cvBuild.card.limits")}</span>
        </p>
        <p className="text-small text-ink-muted">{t("cvBuild.card.once")}</p>
      </div>
      <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
        <Button onClick={onNo}>{t("cvBuild.card.no")}</Button>
        <Button kind="main" icon={FileSearch} onClick={() => onYes(shownAgentOf(agent))}>
          {t("cvBuild.card.yes")}
        </Button>
      </footer>
    </section>
  );
}
