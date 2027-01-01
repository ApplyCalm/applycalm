// Settings' part for the other computer whose applications this one opens (ARCHITECTURE §8): adding
// it, how the connection stands, and forgetting it.
import { Button, ConfirmDialog, Icon } from "@applycalm/ui";
import { CircleCheck, RotateCcw } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PairedComputer } from "../../../shared/other-computer.ts";
import { useOtherComputer } from "../../other/other-now.ts";
import { awayHelp } from "../../other/away-words.ts";
import { OTHER_ROUTE } from "../../other/other-route.ts";
import { computerTitle, nameIn } from "../../other/other-words.ts";
import { Help, lostWords, SeeUpdates, TRY_AGAIN, TryNow } from "../../other/Reached.tsx";
import { PageLink } from "../../workspace/PageLink.tsx";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { AddComputer } from "./AddComputer.tsx";

interface AddRowProps {
  /** This build can meet that computer at ApplyCalm's own server later. */
  readonly knowsServer: boolean;
  /** The other computer took this one off its list. */
  readonly removed: boolean;
  readonly button: RefObject<HTMLButtonElement | null>;
  readonly onAdd: () => void;
}

function AddRow({ knowsServer, removed, button, onAdd }: AddRowProps) {
  const { t } = useTranslation();
  const needs = knowsServer ? t("settings.computer.needsServer") : t("settings.computer.needs");
  return (
    <SettingsRow
      heading="h3"
      title={removed ? t("other.removed") : t("other.add")}
      description={removed ? t("other.removedHelp") : needs}
      control={
        <Button ref={button} size="small" onClick={onAdd}>
          {t("settings.computer.enter")}
        </Button>
      }
    />
  );
}

interface ForgetProps {
  /** What the button says: to forget a computer, or to start over with one that can't be read. */
  readonly words: string;
  readonly detail?: string;
  /** What the other computer is called inside a sentence. */
  readonly computer: string;
  readonly onForget: () => void;
}

/** Forgets the other computer, once the person read what that changes. */
function Forget({ words, detail, computer, onForget }: ForgetProps) {
  const { t } = useTranslation();
  const [asks, setAsks] = useState(false);
  return (
    <>
      <Button size="small" kind="remove" aria-label={detail} onClick={() => setAsks(true)}>
        {words}
      </Button>
      <ConfirmDialog
        open={asks}
        onOpenChange={setAsks}
        title={t("settings.computer.forgetAsk", { name: computer })}
        confirm={t("settings.computer.forget")}
        cancel={t("settings.phones.keep")}
        onConfirm={() => {
          setAsks(false);
          onForget();
        }}
      >
        <p>{t("settings.computer.forgetChanges")}</p>
      </ConfirmDialog>
    </>
  );
}

/** The circle turns inside its square, which stays in line with the name over it. */
const TURNS = "text-link *:origin-center *:animate-spin motion-reduce:*:animate-none";

interface PairedRowProps {
  readonly view: PairedComputer;
  readonly onForget: () => void;
}

function PairedRow({ view, onForget }: PairedRowProps) {
  const { t } = useTranslation();
  const computer = nameIn(t, view);
  const { connection } = view;
  const lost = connection === "open" ? undefined : lostWords(t, { ...view, connection }, computer);
  const waits =
    lost === undefined || connection !== "calling" ? undefined : (
      <span className="flex items-center gap-1">
        <Icon icon={lost.icon} className={TURNS} />
        {lost.words}
      </span>
    );
  const here = (
    <span className="flex items-center gap-1 text-ink">
      <Icon icon={CircleCheck} className="text-success" />
      {view.throughServer ? t("settings.computer.throughServer") : t("settings.phones.here")}
    </span>
  );
  return (
    <SettingsRow
      heading="h3"
      title={<bdi className="wrap-anywhere">{computerTitle(t, view)}</bdi>}
      description={
        connection === "away" ? t("settings.computer.notHere") : (waits ?? lost?.words ?? here)
      }
      control={
        <>
          <PageLink to={OTHER_ROUTE} words={t("settings.computer.open")} />
          <Forget
            words={t("settings.computer.forget")}
            detail={t("settings.computer.forgetNamed", { name: computer })}
            computer={computer}
            onForget={onForget}
          />
        </>
      }
    >
      {connection === "open" || connection === "calling" ? null : (
        <div className="flex flex-col items-start gap-3">
          {connection === "away" ? (
            <Help of={awayHelp(t, view, computer)} look="text-small" />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <TryNow />
            <SeeUpdates view={view} />
          </div>
        </div>
      )}
    </SettingsRow>
  );
}

function UnreadableRow({ onForget }: Pick<PairedRowProps, "onForget">) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      heading="h3"
      title={t("other.unreadable")}
      description={t("settings.computer.unreadableHelp")}
      control={
        <>
          <Button size="small" icon={RotateCcw} onClick={TRY_AGAIN}>
            {t("run.tryAgain")}
          </Button>
          <Forget
            words={t("settings.computer.startOver")}
            computer={t("other.unnamed")}
            onForget={onForget}
          />
        </>
      }
    />
  );
}

export function OtherComputerPart({ visible }: { readonly visible: boolean }) {
  const { t } = useTranslation();
  const view = useOtherComputer();
  const button = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  // A code nobody looks at any more is put away, and the other computer asks nothing more.
  useEffect(() => {
    if (!visible) return undefined;
    return () => {
      setAdding(false);
      void window.applycalm.stopPairingComputer();
    };
  }, [visible]);
  if (view.state === "starting") return null;
  const forget = () => {
    setFailed(false);
    window.applycalm.forgetComputer().catch(() => setFailed(true));
  };
  const { state } = view;
  const steps = adding || state === "pairing" || state === "pairingFailed";
  const trouble = failed ? (
    <p role="alert" className="px-4 text-small text-danger">
      {t("settings.computer.forgetFailed")}
    </p>
  ) : null;
  const removed = state === "alone" && view.removed;
  return (
    <SettingsSection
      part="other-computer"
      title={t("other.title")}
      description={t("settings.computer.about")}
      after={trouble}
    >
      {state === "paired" ? <PairedRow view={view} onForget={forget} /> : null}
      {state === "unreadable" ? <UnreadableRow onForget={forget} /> : null}
      {state === "paired" || state === "unreadable" ? null : (
        <AddRow
          knowsServer={"knowsServer" in view}
          removed={removed}
          button={button}
          onAdd={() => setAdding(true)}
        />
      )}
      {visible && steps ? (
        <AddComputer
          view={view}
          focusAfter={button}
          onNewCode={() => {
            setAdding(true);
            void window.applycalm.stopPairingComputer();
          }}
          onClose={() => {
            setAdding(false);
            void window.applycalm.stopPairingComputer();
          }}
        />
      ) : null}
    </SettingsSection>
  );
}
