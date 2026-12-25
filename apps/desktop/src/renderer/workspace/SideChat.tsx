// An application's side chat, built as T3 Code's side chat pane (SideThreadPane.tsx): a header with
// Delete and Close, the questions with their answers, and a box of its own.
import { Button, ConfirmDialog, Icon, IconButton } from "@applycalm/ui";
import { Hand, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import type { JobView } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import type { SideQuestion } from "../../shared/side-chat.ts";
import type { Waiting } from "../preview/model.ts";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { type Followed, followNewest } from "./feed-follow.ts";
import { focusFieldEnd } from "./field-end.ts";
import { useKept } from "./kept.ts";
import { focusAnswer } from "./QuestionCard.tsx";
import { closeSide, forgetSide, seeSide, SIDE_FIELD, sides } from "./side-box.ts";
import { SideBox } from "./SideBox.tsx";
import { SideExchange } from "./SideExchange.tsx";

interface SideChatProps {
  readonly application: string;
  readonly view: JobView;
  readonly settings: Settings;
  readonly questions: readonly SideQuestion[];
  readonly waiting: Waiting | undefined;
}

/** Closes the side chat, and gives the keys to what it stood over. */
function leave(application: string, waiting?: Waiting): void {
  flushSync(() => closeSide(application));
  if (waiting === "question") focusAnswer();
  else focusFieldEnd();
}

/** Asks before the side chat is deleted, and says when it could not be. */
function DeleteSide({ application }: Pick<SideChatProps, "application">) {
  const { t } = useTranslation();
  const [{ deleting = false }, change] = useKept(sides, application);
  const [failed, setFailed] = useState(false);
  const ask = (now: boolean) => change((side) => ({ ...side, deleting: now }));
  const clear = async () => {
    setFailed(false);
    ask(false);
    try {
      await window.applycalm.clearSideChat(application);
      forgetSide(application);
    } catch (error) {
      setFailed(true);
      throw error;
    }
  };
  return (
    <>
      {failed ? (
        <p role="alert" className="border-b border-line px-4 py-2 text-small text-danger">
          {t("side.notDeleted")}
        </p>
      ) : null}
      <ConfirmDialog
        open={deleting}
        onOpenChange={ask}
        finalFocus={() =>
          document.getElementById(sides.get(application).open ? SIDE_FIELD : COMPOSER_FIELD) ?? true
        }
        title={t("side.deleteTitle")}
        confirm={t("side.delete")}
        cancel={t("side.keep")}
        onConfirm={() => void clear()}
      >
        <p>{t("side.deleteHelp")}</p>
      </ConfirmDialog>
    </>
  );
}

function SideHeader({ application, empty }: { application: string; empty: boolean }) {
  const { t } = useTranslation();
  const [, change] = useKept(sides, application);
  return (
    <header className="flex h-11 shrink-0 items-center gap-1 border-b border-line ps-4 pe-2">
      <h2 className="min-w-0 flex-1 truncate text-body font-medium">{t("side.name")}</h2>
      <IconButton
        icon={Trash2}
        name={t("side.deleteChat")}
        disabled={empty}
        onClick={() => change((side) => ({ ...side, deleting: true }))}
      />
      <IconButton icon={X} name={t("side.close")} onClick={() => leave(application)} />
    </header>
  );
}

/** What the side chat is for, until the person asks something. */
function Nothing({ confirmed }: { readonly confirmed: boolean }) {
  const { t } = useTranslation();
  return (
    <div data-part="side-empty" className="flex flex-col gap-2 text-body">
      <p>{t("side.about")}</p>
      {confirmed ? null : <p className="text-ink-muted">{t("side.beforeSite")}</p>}
    </div>
  );
}

/** The questions and answers, which follow the newest until the person reads back. */
function Exchanges({ application, questions, view }: SideChatProps) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLElement>(null);
  const followed = useRef<Followed>(undefined);
  useEffect(() => {
    if (scroller.current === null) return undefined;
    const now = followNewest(scroller.current, () => undefined);
    followed.current = now;
    return now.stop;
  }, []);
  useLayoutEffect(() => followed.current?.settle());
  const asked = questions.length;
  const before = useRef(asked);
  useLayoutEffect(() => {
    // A question the person just asked shows, wherever they had read back to.
    if (asked > before.current) followed.current?.toEnd();
    before.current = asked;
  }, [asked]);
  return (
    <section
      ref={scroller}
      data-part="side-feed"
      aria-label={t("side.exchanges")}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      {asked === 0 ? (
        <div className="p-4">
          <Nothing confirmed={view.takesPictures} />
        </div>
      ) : (
        <ol className="flex flex-col gap-6 p-4 [overflow-anchor:none]">
          {questions.map((question) => (
            <SideExchange key={question.id} {...{ application, question }} />
          ))}
        </ol>
      )}
    </section>
  );
}

/** That the application under the side chat waits for the person, with the way there. */
function Waits({ application, waiting }: Pick<SideChatProps, "application" | "waiting">) {
  const { t } = useTranslation();
  if (waiting === undefined || waiting === "savedStatus") return null;
  return (
    <div
      data-part="side-waits"
      className="mx-4 mb-2 flex items-center gap-2 rounded-control border border-line py-1 ps-3 pe-1 text-small"
    >
      <Icon icon={Hand} className="shrink-0 text-attention" />
      <p role="status" className="min-w-0 flex-1">
        {t("side.waits")}
      </p>
      <Button size="small" kind="plain" onClick={() => leave(application, waiting)}>
        {t("side.show")}
      </Button>
    </div>
  );
}

export function SideChat(props: SideChatProps) {
  const { application, questions, waiting, view, settings } = props;
  const { t } = useTranslation();
  useEffect(() => focusFieldEnd(SIDE_FIELD), []);
  useEffect(() => seeSide(application, questions), [application, questions]);
  const last = questions.at(-1);
  return (
    <section
      data-part="side-chat"
      aria-label={t("side.name")}
      className="absolute inset-0 flex flex-col"
    >
      <SideHeader application={application} empty={questions.length === 0} />
      <DeleteSide application={application} />
      <Exchanges {...props} />
      <Waits {...{ application, waiting }} />
      <SideBox
        {...{ application, settings }}
        agent={view.agent}
        working={last?.state === "working" ? last.id : undefined}
      />
    </section>
  );
}
