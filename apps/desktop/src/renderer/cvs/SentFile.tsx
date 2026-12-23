import { FolderOpen, Plus } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { OwnFileAdded } from "../../shared/cvs.ts";
import { CV_FILE_BYTES_MAX } from "../../shared/import.ts";
import { megabytes } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { SentFilePick } from "./SentFilePick.tsx";
import type { OpenCv } from "./view.ts";

/** What the page does with the person's own file of a CV. A preview page has none. */
export interface OwnFileActions {
  readonly choose: (cv: string, own: boolean) => Promise<void>;
  readonly add: (cv: string) => Promise<OwnFileAdded>;
  readonly show: (cv: string) => Promise<void>;
}

interface SentFileProps {
  readonly cv: OpenCv;
  readonly actions: OwnFileActions | undefined;
}

/** Why a file was not added, in the words an import has for the same file, or null. */
function useTurnedAway() {
  const { t } = useTranslation();
  const locale = useLocale();
  return (added: OwnFileAdded): string | null => {
    if (added === "notCv") return t("import.notCvHelp");
    if (added === "unopened") return t("import.unopenedHelp");
    if (added === "tooBig")
      return t("import.tooBigHelp", { size: megabytes(CV_FILE_BYTES_MAX / 1024 / 1024, locale) });
    return null;
  };
}

/**
 * Moves the keyboard to the file chosen in `choice` once the person added one, as the button it was
 * on is gone then. Gives a way to say that they are adding one, or that none came.
 */
function useFocusOnAdded(original: OpenCv["original"], choice: RefObject<HTMLElement | null>) {
  const adding = useRef(false);
  useEffect(() => {
    if (original === null || !adding.current) return;
    adding.current = false;
    choice.current?.querySelector<HTMLElement>("[role=radio][aria-checked=true]")?.focus();
  }, [original, choice]);
  return (now: boolean) => {
    adding.current = now;
  };
}

/** The page's steps on the CV's own file, and what the last one came to when it did not work. */
function useSteps(
  { id: cv, original }: OpenCv,
  actions: OwnFileActions | undefined,
  choice: RefObject<HTMLElement | null>,
) {
  const { t } = useTranslation();
  const turnedAway = useTurnedAway();
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const focusOnAdded = useFocusOnAdded(original, choice);
  const act = async (failed: string, doing: () => Promise<string | null>) => {
    setProblem(null);
    try {
      setProblem(await doing());
    } catch (error) {
      // The person sees what did not happen. The cause goes to the developer console.
      console.error(error);
      setProblem(failed);
    }
  };
  const add = async () => {
    setAdding(true);
    focusOnAdded(true);
    let kept = false;
    await act(t("cvs.addOwnFailed"), async () => {
      const outcome = await actions?.add(cv);
      kept = outcome === "added";
      return outcome === undefined ? null : turnedAway(outcome);
    });
    if (!kept) focusOnAdded(false);
    setAdding(false);
  };
  return {
    problem,
    adding,
    add: () => void add(),
    choose: (own: boolean) =>
      void act(t("settings.saveFailed"), async () => {
        await actions?.choose(cv, own);
        return null;
      }),
    show: () =>
      void act(t("sentFile.showFailed"), async () => {
        await actions?.show(cv);
        return null;
      }),
  };
}

function Problem({ words }: { readonly words: string | null }) {
  if (words === null) return null;
  return (
    <p role="alert" className="text-small text-pretty text-danger">
      {words}
    </p>
  );
}

/** Which file of the CV employers get, and the person's own file, to show or to add. */
export function SentFile({ cv, actions }: SentFileProps) {
  const { t } = useTranslation();
  const choice = useRef<HTMLDivElement>(null);
  const { problem, adding, add, choose, show } = useSteps(cv, actions, choice);
  const { original } = cv;
  if (original === null)
    return (
      <>
        <p className="text-body text-pretty">{t("cvs.noOwn")}</p>
        <Problem words={problem} />
        <Button
          icon={Plus}
          className="self-start aria-disabled:bg-sunken aria-disabled:text-ink-muted"
          aria-disabled={adding}
          onClick={adding ? undefined : add}
        >
          {t("cvs.addOwn")}
        </Button>
      </>
    );
  return (
    <>
      <div ref={choice} className="contents">
        <SentFilePick
          file={original}
          own={original.goes}
          choose={choose}
          label={t("cvs.sent")}
          madeNote={t("cvs.madeNote")}
        />
      </div>
      <Problem words={problem} />
      <p className="text-small text-pretty text-ink-muted">{t("cvs.sentHint")}</p>
      <Button icon={FolderOpen} className="self-start" onClick={show}>
        {t("sentFile.show")}
      </Button>
    </>
  );
}
