// Under the CV card of an application two models tailored a CV for: the way to the two versions side
// by side, which one the person kept, or what the other one still lacks.
import { Button, FOCUS } from "@applycalm/ui";
import { Columns2, Trash2 } from "lucide-react";
import { use, useState } from "react";
import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import { CommandDismissed, CoversPage } from "../frame/covered.ts";
import { AskJob, type NamedJob } from "../frame/job-changes.tsx";
import type { ComparedCv } from "./fork-item.ts";
import { CompareContext } from "./use-comparison.ts";

/** Whether two models made their versions and the person has not kept one yet. */
export const asksToCompare = (compare: ComparedCv | undefined): boolean =>
  compare?.state === "ready" && !compare.plain && compare.kept === undefined;

interface CompareProps {
  readonly look: "main" | "quiet" | "plain";
}

function Compare({ look }: CompareProps) {
  const { t } = useTranslation();
  const open = use(CompareContext);
  return (
    <Button
      kind={look}
      size={look === "main" ? "usual" : "small"}
      icon={Columns2}
      aria-haspopup="dialog"
      className={look === "plain" ? "-ms-2 self-start" : "self-start"}
      onClick={open}
    >
      {t("twoModels.compare")}
    </Button>
  );
}

/** The other version, which is not there to compare yet. */
function NotYet({ state, other }: Pick<ComparedCv, "state" | "other">) {
  const { t } = useTranslation();
  const name = isolated(other.name);
  return (
    <p className="flex flex-wrap gap-x-2 text-ink-muted">
      <span>
        {state === "making" ? t("twoModels.making", { name }) : t("twoModels.waiting", { name })}
      </span>
      <a
        href={other.href}
        className={`rounded-control text-ink underline underline-offset-2 ${FOCUS}`}
      >
        {t("twoModels.openOther")}
      </a>
    </p>
  );
}

/** Both versions are the same, so there is nothing to compare, and the copy can go. */
function Same({ copy }: { readonly copy: NamedJob | undefined }) {
  const { t } = useTranslation();
  const dismissed = use(CommandDismissed);
  const [asked, setAsked] = useState(false);
  return (
    <div className="flex flex-col items-start gap-1">
      <p className="text-ink-muted">{t("twoModels.alike")}</p>
      {copy === undefined ? null : (
        <Button
          size="small"
          kind="plain"
          icon={Trash2}
          aria-haspopup="dialog"
          className="-ms-2"
          onClick={() => setAsked(true)}
        >
          {t("twoModels.deleteAlike")}
        </Button>
      )}
      {asked && copy !== undefined ? (
        <>
          <CoversPage />
          <AskJob
            kind="delete"
            job={copy}
            onClose={(event) => {
              dismissed?.(event);
              setAsked(false);
            }}
          />
        </>
      ) : null}
    </div>
  );
}

interface CompareRowProps {
  readonly compare: ComparedCv;
  /** Comparing is the step's one main action now. */
  readonly main: boolean;
}

export function CompareRow({ compare, main }: CompareRowProps) {
  const { t } = useTranslation();
  const { state, other, kept, copy } = compare;
  if (state === "making" || state === "waiting") return <NotYet {...{ state, other }} />;
  if (kept !== undefined)
    return (
      <div className="flex flex-col gap-1 text-small">
        <p className="text-ink-muted">
          {kept === "here"
            ? t("twoModels.keptHere")
            : t("twoModels.keptOther", { name: isolated(other.name) })}
        </p>
        {state === "same" ? null : <Compare look="plain" />}
      </div>
    );
  if (state === "same") return <Same copy={copy} />;
  if (!asksToCompare(compare)) return <Compare look="quiet" />;
  return (
    <div className="flex flex-col gap-2">
      <p>{t("twoModels.ready")}</p>
      <Compare look={main ? "main" : "quiet"} />
    </div>
  );
}
