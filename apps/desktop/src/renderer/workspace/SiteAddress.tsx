// The site a yes is for, on the card that asks about it and where one press says that yes for a copy.
import { FOCUS, Icon } from "@applycalm/ui";
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface SiteAddressProps {
  readonly host: string | undefined;
  readonly address: string;
  /** What opens the page. It stands beside the address, as a row of its own would hide the answers. */
  readonly open?: ReactNode;
}

/** The host whole, where no scroll hides its end, and the address of the form on it. */
export function SiteAddress({ host, address, open }: SiteAddressProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-body font-medium break-all">
        <bdi>{host}</bdi>
      </p>
      {/* A long address scrolls inside, so the buttons stay close under the host. One line
          is as tall as the small button, so their words stand level in every text size. */}
      <div className="flex flex-wrap items-start gap-2">
        <div
          role="region"
          aria-label={t("site.address")}
          tabIndex={0}
          dir="ltr"
          className={`max-h-20 min-w-0 flex-1 overflow-y-auto rounded-control bg-sunken px-3 py-1 text-small leading-6! break-all ${FOCUS}`}
        >
          {address}
        </div>
        {open}
      </div>
    </div>
  );
}

/** What a yes to a job board's own form can cost the person there. */
export function BoardRisk() {
  const { t } = useTranslation();
  return (
    <p className="flex gap-2 text-body">
      <Icon icon={TriangleAlert} className="mt-1 text-attention" />
      <span className="min-w-0 text-pretty">{t("site.boardRisk")}</span>
    </p>
  );
}
