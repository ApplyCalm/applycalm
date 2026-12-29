import { ExternalLink, TriangleAlert } from "lucide-react";
import { use, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Dialog, Icon, TextField } from "@applycalm/ui";
import { PART_MAX, type ProblemCheck, TITLE_MAX } from "../../shared/problem-report.ts";
import { listed } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { ReportContext, type Reporting } from "./report-context.ts";
import { outcomeWords, privateWords } from "./report-words.ts";
import { type OpenReport, useReport } from "./use-report.ts";

/** The report itself: every word that leaves this computer is in one of these fields. */
function Fields({ report }: { readonly report: OpenReport }) {
  const { t } = useTranslation();
  const { draft, details, change } = report;
  // A field that opens with text shows it all, and keeps its size while the person types.
  const [rows] = useState(draft.happened === "" ? 2 : 5);
  return (
    <>
      <TextField
        label={t("report.titleField")}
        defaultValue={draft.title}
        description={t("report.titleHelp")}
        error={report.outcome === "untitled" ? t("report.untitled") : undefined}
        maxLength={TITLE_MAX}
        onChange={(title) => change({ title })}
      />
      <TextField
        multiline
        rows={rows}
        label={t("report.happened")}
        defaultValue={draft.happened}
        maxLength={PART_MAX}
        onChange={(happened) => change({ happened })}
      />
      <TextField
        multiline
        rows={2}
        label={t("report.expected")}
        defaultValue={draft.expected}
        maxLength={PART_MAX}
        onChange={(expected) => change({ expected })}
      />
      <TextField
        // The field keeps its own text, so it is made again once the details are there.
        key={details === undefined ? "reading" : "read"}
        multiline
        rows={5}
        label={t("report.details")}
        description={t("report.detailsHelp")}
        error={report.unread ? t("report.detailsUnread") : undefined}
        defaultValue={draft.details ?? details ?? ""}
        disabled={details === undefined}
        maxLength={PART_MAX}
        onChange={(changed) => change({ details: changed })}
      />
    </>
  );
}

/** What the app found in the text, which the person reads before they press. */
function Found({ said }: { readonly said: ProblemCheck }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const kinds = listed(
    said.mayHold.map((kind) => privateWords(t, kind)),
    language,
  );
  return (
    <>
      {said.mayHold.length === 0 ? null : (
        <p role="status" className="flex items-start gap-2 text-small">
          <Icon icon={TriangleAlert} className="mt-0.5 text-attention" />
          {t("report.mayHold", { kinds })}
        </p>
      )}
      {said.knewPerson ? null : (
        <p role="status" className="text-small">
          {t("report.personUnread")}
        </p>
      )}
      {said.whole ? null : (
        <p role="status" className="text-small">
          {t("report.tooLong")}
        </p>
      )}
    </>
  );
}

function OutcomeLine({ outcome }: Pick<OpenReport, "outcome">) {
  const { t } = useTranslation();
  if (outcome === undefined || outcome === "untitled") return null;
  const { words, trouble } = outcomeWords(t, outcome);
  return (
    <p role={trouble ? "alert" : "status"} className={`text-small ${trouble ? "text-danger" : ""}`}>
      {words}
    </p>
  );
}

function OpenDialog({ reporting }: { readonly reporting: Reporting }) {
  const { t } = useTranslation();
  const report = useReport(reporting);
  const [cleared, setCleared] = useState(0);
  return (
    <Dialog
      open
      onClose={reporting.close}
      title={t("report.title")}
      description={t("report.intro")}
      footer={
        <>
          {/* Beside the buttons, so it is in view before a press, however far the fields scroll. */}
          <div className="flex w-full flex-col gap-1 pb-2">
            <p className="text-small text-ink-muted">{t("report.public")}</p>
            {report.said === undefined ? null : <Found said={report.said} />}
            <OutcomeLine outcome={report.outcome} />
          </div>
          <span className="me-auto flex gap-2">
            <Button disabled={!report.ready} onClick={() => void report.copy()}>
              {t("report.copy")}
            </Button>
            <Button
              kind="plain"
              onClick={() => {
                report.clear();
                setCleared(cleared + 1);
              }}
            >
              {t("report.clear")}
            </Button>
          </span>
          <Button onClick={(event) => reporting.close(event.nativeEvent)}>
            {t("report.close")}
          </Button>
          <Button
            kind="main"
            icon={ExternalLink}
            disabled={!report.ready}
            onClick={() => void report.open()}
          >
            {t("report.open")}
          </Button>
        </>
      }
    >
      <p className="text-small text-ink-muted">{t("report.security")}</p>
      <Fields key={cleared} report={report} />
    </Dialog>
  );
}

/** Report a problem, drawn in the page or in Settings, whichever the person has open. */
export function ReportDialog() {
  const reporting = use(ReportContext);
  return reporting.open ? <OpenDialog reporting={reporting} /> : null;
}
