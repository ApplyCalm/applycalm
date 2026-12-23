import { FolderOpen, Plus } from "lucide-react";
import { useState } from "react";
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

/** The page's steps on the CV's own file, and what the last one came to when it did not work. */
function useSteps(cv: string, actions: OwnFileActions | undefined) {
  const { t } = useTranslation();
  const turnedAway = useTurnedAway();
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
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
    await act(t("cvs.addOwnFailed"), async () =>
      actions === undefined ? null : turnedAway(await actions.add(cv)),
    );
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
  const { problem, adding, add, choose, show } = useSteps(cv.id, actions);
  const { original } = cv;
  if (original === null)
    return (
      <>
        <p className="text-body text-pretty">{t("cvs.noOwn")}</p>
        <Problem words={problem} />
        <Button icon={Plus} className="self-start" disabled={adding} onClick={add}>
          {t("cvs.addOwn")}
        </Button>
      </>
    );
  return (
    <>
      <SentFilePick
        file={original}
        own={original.goes}
        choose={choose}
        label={t("cvs.sent")}
        madeNote={t("cvs.madeNote")}
      />
      <Problem words={problem} />
      <p className="text-small text-pretty text-ink-muted">{t("cvs.sentHint")}</p>
      <Button icon={FolderOpen} className="self-start" onClick={show}>
        {t("sentFile.show")}
      </Button>
    </>
  );
}
