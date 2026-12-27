// What the ready card says of its form and offers for it: Review the form while the page is open,
// and once the page is gone with all that was filled, the ways to have it filled or opened again.
import { Button } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { AppWindow, FilePen, ScanSearch } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { useRunActions } from "./run-actions.ts";

type Ready = Extract<FeedItem, { kind: "ready" }>;

/** The card's title. One whose form was sent, or may have been, is a record of what was filled. */
export function readyTitle(t: TFunction, { sent, gone }: Pick<Ready, "sent" | "gone">): string {
  if (sent !== undefined) return t("ready.record");
  return gone === undefined ? t("status.ready") : t("ready.gone");
}

/** Presses one after another: whether one is at work, and whether the last did nothing. */
function usePress(does: (() => Promise<boolean>) | undefined) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const press = async () => {
    if (does === undefined || state === "busy") return;
    setState("busy");
    try {
      setState((await does()) ? "idle" : "failed");
    } catch (error) {
      // The words beside the button say so. The cause goes to the developer console.
      console.error(error);
      setState("failed");
    }
  };
  return { press: () => void press(), busy: state === "busy", failed: state === "failed" };
}

const Failed = ({ words }: { readonly words: string }) => (
  <p role="alert" className="basis-full text-small text-danger">
    {words}
  </p>
);

/** Opens the form's page with nothing filled in, for the person to read or fill themselves. */
function OpenPage() {
  const { t } = useTranslation();
  const { press, busy, failed } = usePress(useRunActions()?.openForm);
  return (
    <>
      <Button icon={AppWindow} aria-disabled={busy} onClick={press}>
        {t("ready.openPage")}
      </Button>
      {failed ? <Failed words={t("ready.openFailed")} /> : null}
    </>
  );
}

/** Has the agent open the page and fill the form again, which stops before Submit as before. */
function FillAgain() {
  const { t } = useTranslation();
  const { press, busy, failed } = usePress(useRunActions()?.fillAgain);
  return (
    <>
      <Button kind="main" icon={FilePen} aria-disabled={busy} onClick={press}>
        {t("ready.fillAgain")}
      </Button>
      {failed ? <Failed words={t("ready.fillFailed")} /> : null}
    </>
  );
}

const ROW = "mt-4 flex flex-wrap gap-2";

/** The page is gone, and what was filled with it. `fills` offers to have it filled again. */
function Gone({ gone, sent }: Pick<Ready, "gone" | "sent">) {
  const { t } = useTranslation();
  const fills = gone === "fills";
  return (
    <>
      {sent === undefined ? (
        <p className="mt-3 text-body text-pretty">
          {fills ? t("ready.goneFills") : t("ready.goneStays")}
        </p>
      ) : null}
      <div className={ROW}>
        {fills ? <FillAgain /> : null}
        <OpenPage />
      </div>
    </>
  );
}

/** Brings the form's tab on show. Only the card of the form that waits now leads. */
function Review({ waits }: { readonly waits: boolean }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const [notOpen, setNotOpen] = useState(false);
  const review = () => void actions?.reviewForm().then((shown) => setNotOpen(!shown));
  return (
    <div className={ROW}>
      <Button kind={waits ? "main" : "quiet"} icon={ScanSearch} onClick={review}>
        {t("ready.review")}
      </Button>
      {notOpen ? (
        <>
          <p role="status" className="basis-full text-small text-ink-muted">
            {t("ready.notOpen")}
          </p>
          <OpenPage />
        </>
      ) : null}
    </div>
  );
}

/** The card's words and buttons under what it counts. One that was sent has none. */
export function ReadyActions({ item }: { readonly item: Ready }) {
  if (item.sent === "yes") return null;
  return item.gone === undefined ? <Review waits={item.waits === true} /> : <Gone {...item} />;
}
