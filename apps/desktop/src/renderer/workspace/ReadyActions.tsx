// What the ready card says of its form and offers for it: Review the form while the page is open,
// and once the page is gone with all that was filled, the ways to have it filled or opened again.
import { Button } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { AppWindow, FilePen, ScanSearch, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { FormPress } from "../../shared/sent-form.ts";
import type { FeedItem } from "../preview/model.ts";
import { useRunActions } from "./run-actions.ts";

type Ready = Extract<FeedItem, { kind: "ready" }>;

/** The card's title. One that a newer form or the person's send left behind is a record. */
export function readyTitle(t: TFunction, { sent, gone }: Pick<Ready, "sent" | "gone">): string {
  if (sent !== undefined || gone === "over") return t("ready.record");
  if (gone === "filling") return t("ready.filling");
  return gone === undefined ? t("status.ready") : t("ready.gone");
}

type Way = "openForm" | "fillAgain" | "askSiteAgain";

/**
 * The card's presses, one at a time for all its buttons, as opening the page under an agent that
 * fills it again would break into its work. `ended` is how the last one ended, if it did nothing.
 */
function usePresses() {
  const actions = useRunActions();
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState<{ readonly way: Way; readonly how: FormPress }>();
  const press = async (way: Way) => {
    if (actions === undefined || busy) return;
    setBusy(true);
    setEnded(undefined);
    try {
      // Where nothing asks about the site any more, the card reads what stands now and says it.
      const how =
        way === "askSiteAgain"
          ? await actions[way]().then(() => "done" as const)
          : await actions[way]();
      setEnded({ way, how });
    } catch (error) {
      // The words beside the button say so. The cause goes to the developer console.
      console.error(error);
      setEnded({ way, how: "failed" });
    } finally {
      setBusy(false);
    }
  };
  return { busy, ended, press: (way: Way) => () => void press(way) };
}
type Presses = ReturnType<typeof usePresses>;

/** Why the last press did nothing, and the way on where the site has no yes any more. */
function Ended({ busy, ended, press }: Presses) {
  const { t } = useTranslation();
  if (ended === undefined || ended.how === "done") return null;
  const taken = ended.how === "notConfirmed";
  const failed = ended.way === "fillAgain" ? t("ready.fillFailed") : t("ready.openFailed");
  return (
    <>
      <p role="alert" className="basis-full text-small text-pretty text-danger">
        {taken ? t("ready.siteTaken") : failed}
      </p>
      {taken ? (
        <Button icon={ShieldCheck} aria-disabled={busy} onClick={press("askSiteAgain")}>
          {t("ready.confirmSite")}
        </Button>
      ) : null}
    </>
  );
}

/** Opens the form's page with nothing filled in, for the person to read or fill themselves. */
function OpenPage({ busy, press }: Presses) {
  const { t } = useTranslation();
  return (
    <Button icon={AppWindow} aria-disabled={busy} onClick={press("openForm")}>
      {t("ready.openPage")}
    </Button>
  );
}

const ROW = "mt-4 flex flex-wrap gap-2";

/** The words on a form whose page is gone, or none where the title or the line below says it. */
function goneWords(t: TFunction, { gone, sent }: Pick<Ready, "gone" | "sent">) {
  if (sent !== undefined || gone === "filling") return undefined;
  if (gone === "fills") return t("ready.goneFills");
  if (gone === "opened") return t("ready.goneOpened");
  return gone === "queued" ? t("ready.goneQueued") : t("ready.goneStays");
}

/** The page is gone, and what was filled with it. */
function Gone(card: Pick<Ready, "gone" | "sent">) {
  const { t } = useTranslation();
  const presses = usePresses();
  const { gone } = card;
  const words = goneWords(t, card);
  const fills = gone === "fills" || gone === "opened";
  return (
    <>
      {words === undefined ? null : <p className="mt-3 text-body text-pretty">{words}</p>}
      {fills || gone === "opens" ? (
        <div className={ROW}>
          {fills ? (
            // Over a page the person may be filling in themselves, it is no main step.
            <Button
              kind={gone === "fills" ? "main" : "quiet"}
              icon={FilePen}
              aria-disabled={presses.busy}
              onClick={presses.press("fillAgain")}
            >
              {t("ready.fillAgain")}
            </Button>
          ) : null}
          <OpenPage {...presses} />
          <Ended {...presses} />
        </div>
      ) : null}
    </>
  );
}

/** Brings the form's tab on show. Only the card of the form that waits now leads. */
function Review({ waits }: { readonly waits: boolean }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const presses = usePresses();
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
          <OpenPage {...presses} />
          <Ended {...presses} />
        </>
      ) : null}
    </div>
  );
}

/** The card's words and buttons under what it counts. One that is a record alone has none. */
export function ReadyActions({ item }: { readonly item: Ready }) {
  if (item.sent === "yes" || item.gone === "over") return null;
  return item.gone === undefined ? <Review waits={item.waits === true} /> : <Gone {...item} />;
}
