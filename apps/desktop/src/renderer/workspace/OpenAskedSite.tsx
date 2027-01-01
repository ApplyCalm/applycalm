// The button beside a site card's address, which opens the page in ApplyCalm so the person can look
// at the site before they say whose it is.
import { Button, Icon } from "@applycalm/ui";
import { AppWindow, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { latestMoves } from "../latest.ts";
import { useCardActions } from "./card-actions.ts";

type Site = Extract<FeedItem, { kind: "site" }>;

interface OpenAskedSiteProps extends Pick<Site, "at"> {
  readonly domain: string | undefined;
}

interface OpenPageProps {
  /** Opens the page, and gives false when it did not open. */
  readonly open: () => Promise<boolean | undefined>;
  /** The id of the words that say whose page it is, where several such buttons stand. */
  readonly describedBy?: string;
}

/** A list beside a page is short, and the words come under the button that failed. */
const intoSight = (words: HTMLElement | null) => words?.scrollIntoView({ block: "nearest" });

/** The button alone, with the words for a page that did not open. */
export function OpenPage({ open, describedBy }: OpenPageProps) {
  const { t } = useTranslation();
  const [presses] = useState(latestMoves);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const press = async () => {
    const latest = presses.begin();
    setFailed(false);
    setOpening(true);
    try {
      const opened = await open();
      if (latest()) setFailed(opened === false);
    } catch {
      if (latest()) setFailed(true);
    } finally {
      if (latest()) setOpening(false);
    }
  };
  return (
    <>
      <Button
        size="small"
        {...(opening ? {} : { icon: AppWindow })}
        aria-busy={opening}
        data-part="open-page"
        aria-describedby={describedBy}
        onClick={() => void press()}
      >
        {/* The words stay, so nothing beside the button moves. */}
        {opening ? (
          <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
        ) : null}
        {t("site.open")}
      </Button>
      {failed ? (
        <p ref={intoSight} role="alert" className="basis-full text-small text-danger">
          {t("site.openFailed")}
        </p>
      ) : null}
    </>
  );
}

/** The button that opens the page, or where the person can look at it. */
export function OpenAskedSite({ domain, at }: OpenAskedSiteProps) {
  const { t } = useTranslation();
  const actions = useCardActions();
  const open = actions?.openAskedSite;
  if (domain === undefined) return null;
  if (actions?.there !== undefined)
    return (
      <p className="basis-full text-small text-pretty text-ink-muted">
        {t("other.lookThere", { computer: actions.there.computer })}
      </p>
    );
  return <OpenPage open={async () => open?.({ domain, asked: at.toISOString() })} />;
}
