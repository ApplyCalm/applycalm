// The button under a site card's address, which opens the page in ApplyCalm so the person can look
// at the site before they say whose it is.
import { Button } from "@applycalm/ui";
import { AppWindow } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { latestMoves } from "../latest.ts";
import { useRunActions } from "./run-actions.ts";

type Site = Extract<FeedItem, { kind: "site" }>;

interface OpenAskedSiteProps extends Pick<Site, "at"> {
  readonly domain: string | undefined;
}

export function OpenAskedSite({ domain, at }: OpenAskedSiteProps) {
  const { t } = useTranslation();
  const open = useRunActions()?.openAskedSite;
  const [presses] = useState(latestMoves);
  const [failed, setFailed] = useState(false);
  if (domain === undefined) return null;
  const press = async () => {
    const latest = presses.begin();
    try {
      const opened = await open?.({ domain, asked: at.toISOString() });
      if (latest()) setFailed(opened === false);
    } catch {
      if (latest()) setFailed(true);
    }
  };
  return (
    <div className="mt-3 flex flex-col items-start gap-1">
      <Button size="small" icon={AppWindow} onClick={() => void press()}>
        {t("site.open")}
      </Button>
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("site.openFailed")}
        </p>
      ) : null}
    </div>
  );
}
