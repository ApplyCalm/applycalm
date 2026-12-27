// What the ready card says of its form and offers for it: Review the form while the page is open,
// and once the page is gone with all that was filled, the ways to have it filled or opened again.
import { Button, Icon } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { AppWindow, FilePen, LoaderCircle, ScanSearch, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AskedAgain, FormWay } from "../../shared/form-asks.ts";
import type { FormPress } from "../../shared/sent-form.ts";
import type { FeedItem } from "../preview/model.ts";
import { useRunActions } from "./run-actions.ts";

type Ready = Extract<FeedItem, { kind: "ready" }>;

/** The card's title. One that a newer form or the person's send left behind is a record. */
export function readyTitle(t: TFunction, { sent, gone }: Pick<Ready, "sent" | "gone">): string {
  if (sent !== undefined || gone === "over") return t("ready.record");
  if (gone === "filling") return t("ready.filling");
  if (gone === "opened") return t("ready.openAgain");
  return gone === undefined ? t("status.ready") : t("ready.gone");
}

type Way = FormWay | "askSiteAgain";
type How = FormPress | AskedAgain;

/**
 * The card's presses, one at a time for all its buttons, as opening the page under an agent that
 * fills it again would break into its work. `ended` is how the last one ended, if it did nothing.
 */
function usePresses(opened?: () => void) {
  const actions = useRunActions();
  const [busy, setBusy] = useState<Way>();
  const [ended, setEnded] = useState<{ readonly way: Way; readonly how: How }>();
  const press = async (way: Way) => {
    if (actions === undefined || busy !== undefined) return;
    setBusy(way);
    setEnded(undefined);
    // The press that found the site taken back goes on once the person says yes to it again.
    const first =
      ended?.how === "notConfirmed" && ended.way !== "askSiteAgain" ? ended.way : undefined;
    try {
      const how = way === "askSiteAgain" ? await actions[way](first) : await actions[way]();
      setEnded({ way, how });
      if (way === "openForm" && how === "done") opened?.();
    } catch (error) {
      // The words beside the button say so. The cause goes to the developer console.
      console.error(error);
      setEnded({ way, how: "failed" });
    } finally {
      setBusy(undefined);
    }
  };
  return { busy, ended, press: (way: Way) => () => void press(way) };
}
type Presses = ReturnType<typeof usePresses>;

/** What the last press on the card did not do, and why. */
function endWords(t: TFunction, { way, how }: NonNullable<Presses["ended"]>): string | undefined {
  if (how === "done" || how === "asked") return undefined;
  if (how === "notConfirmed") return t("ready.siteTaken");
  if (how === "confirmed") return t("ready.siteConfirmed");
  // The strip over the message box names the other one and has this button.
  if (how === "otherSent") return t("ready.otherSent", { button: t("fork.goOn") });
  if (way === "askSiteAgain") return t("ready.askNotNow");
  return way === "fillAgain" ? t("ready.fillFailed") : t("ready.openFailed");
}

/** Asks about the site once more, which the person took back in Settings. */
function ConfirmSite({ busy, press, leads }: Presses & { readonly leads: boolean }) {
  const { t } = useTranslation();
  return (
    <Button
      kind={leads ? "main" : "quiet"}
      icon={ShieldCheck}
      aria-disabled={busy !== undefined}
      onClick={press("askSiteAgain")}
    >
      {t("ready.confirmSite")}
    </Button>
  );
}

/** Why an empty browser tab opened no page, in the middle under its button. */
export function NotOpened({ children }: { readonly children: string }) {
  return (
    <div className="flex basis-full justify-center">
      <p role="alert" className="max-w-80 text-center text-small text-balance text-danger">
        {children}
      </p>
    </div>
  );
}

/** Why the last press did nothing, and the way on where the site has no yes any more. */
function Ended({ inTab = false, ...presses }: Presses & { readonly inTab?: boolean }) {
  const { t } = useTranslation();
  const { ended } = presses;
  const words = ended && endWords(t, ended);
  if (words === undefined) return null;
  return (
    <>
      {inTab ? (
        <NotOpened>{words}</NotOpened>
      ) : (
        <p role="alert" className="basis-full text-small text-pretty text-danger">
          {words}
        </p>
      )}
      {ended?.how === "notConfirmed" ? <ConfirmSite {...presses} leads={false} /> : null}
    </>
  );
}

interface OpensProps {
  readonly name: string;
  readonly opening: boolean;
  /** Whether another press goes on, so this one does nothing. */
  readonly off?: boolean;
  readonly onPress: () => void;
}

/** A button that opens a page, and says so while the page is looked up. */
export function OpensPage({ name, opening, off = opening, onPress }: OpensProps) {
  const { t } = useTranslation();
  return (
    <Button
      {...(opening ? {} : { icon: AppWindow })}
      aria-busy={opening}
      aria-disabled={off}
      onClick={off ? undefined : onPress}
    >
      {opening ? (
        <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
      ) : null}
      {opening ? t("ready.opening") : name}
    </Button>
  );
}

/** Opens the form's page with nothing filled in, for the person to read or fill themselves. */
function OpenPage({ busy, press }: Presses) {
  const { t } = useTranslation();
  const opening = busy === "openForm";
  const off = busy !== undefined;
  return <OpensPage name={t("ready.openPage")} {...{ opening, off }} onPress={press("openForm")} />;
}

/** The same button on its own, in a browser tab with no page. */
export function OpenFormPage() {
  const presses = usePresses();
  return (
    <>
      <OpenPage {...presses} />
      <Ended {...presses} inTab />
    </>
  );
}

const ROW = "mt-4 flex flex-wrap gap-2";

/** The words on a form whose page is gone, or none where the title or the line below says it. */
function goneWords(t: TFunction, { gone, sent }: Pick<Ready, "gone" | "sent">) {
  if (gone === "siteTaken") return t("ready.siteTaken");
  if (gone === "maySent") return t("ready.maybeSent");
  if (sent !== undefined || gone === "filling") return undefined;
  if (gone === "fills") return t("ready.goneFills");
  if (gone === "opened") return t("ready.goneOpened");
  return gone === "queued" ? t("ready.goneQueued") : t("ready.goneStays");
}

/** Has the agent fill the form again. Over a page the person may be in, it is no main step. */
function FillAgain({ busy, press, leads }: Presses & { readonly leads: boolean }) {
  const { t } = useTranslation();
  return (
    <Button
      kind={leads ? "main" : "quiet"}
      icon={FilePen}
      aria-disabled={busy !== undefined}
      onClick={press("fillAgain")}
    >
      {t("ready.fillAgain")}
    </Button>
  );
}

/** The page is gone, and what was filled with it. */
function Gone(card: Pick<Ready, "gone" | "sent">) {
  const { t } = useTranslation();
  const presses = usePresses();
  const { gone } = card;
  const words = goneWords(t, card);
  const fills = gone === "fills" || gone === "opened";
  const opens = fills || gone === "opens" || gone === "maySent";
  const taken = gone === "siteTaken";
  // The card's own words say that the site was taken back, with the button.
  const said = taken && presses.ended?.how === "notConfirmed";
  return (
    <>
      {words === undefined ? null : <p className="mt-3 text-body text-pretty">{words}</p>}
      {opens || taken ? (
        <div className={ROW}>
          {taken ? <ConfirmSite {...presses} leads /> : null}
          {fills ? <FillAgain {...presses} leads={gone === "fills"} /> : null}
          {opens ? <OpenPage {...presses} /> : null}
          {said ? null : <Ended {...presses} />}
        </div>
      ) : null}
    </>
  );
}

/** Brings the form's tab on show. Only the card of the form that waits now leads. */
function Review({ waits }: { readonly waits: boolean }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const [notOpen, setNotOpen] = useState(false);
  const presses = usePresses(() => setNotOpen(false));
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
