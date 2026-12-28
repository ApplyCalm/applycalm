import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView } from "react-native";
import type { JobCv } from "../../finds/cvs-of-jobs.ts";
import { isolated, joined } from "../../isolated.ts";
import type { ListedCv } from "../../jobs/cv-list.ts";
import { Card } from "../../parts/Card.tsx";
import { LinkRow } from "../../parts/LinkRow.tsx";
import { Rows } from "../../parts/Rows.tsx";
import { Sheet } from "../../parts/Sheet.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { Choice } from "../Choice.tsx";
import { SheetCancel, SheetHead } from "../live/sheet-ends.tsx";

interface StartCvsProps {
  readonly chosen: readonly JobCv[];
  readonly cvs: readonly ListedCv[];
  readonly off: boolean;
  readonly onPick: (job: string, cv: string) => void;
}

/** The CVs to pick one of for a job. The chosen one carries a tick. */
function PickCv({
  row: { job, cv },
  cvs,
  onPick,
  onClose,
}: Pick<StartCvsProps, "cvs" | "onPick"> & {
  readonly row: JobCv;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet onClose={onClose}>
      <SheetHead>
        <SheetTitle>{t("finds.chooseCv", { title: isolated(job.title) })}</SheetTitle>
      </SheetHead>
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <Rows inset={SPACE.xl}>
          {cvs.map(({ id, name, title }) => (
            <Choice
              key={id}
              label={name}
              note={title === "" ? undefined : title}
              chosen={id === cv.id}
              inset={SPACE.xl}
              onChoose={() => {
                onPick(job.id, id);
                onClose();
              }}
            />
          ))}
        </Rows>
      </ScrollView>
      <SheetCancel onClose={onClose} />
    </Sheet>
  );
}

/** Each chosen job with the CV that goes with it. A press picks another one. */
export function StartCvs({ chosen, cvs, off, onPick }: StartCvsProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [about, setAbout] = useState<string>();
  const row = chosen.find(({ job }) => job.id === about);
  return (
    <>
      <Card title={t("finds.prepareCv")}>
        {chosen.map(({ job, cv, best }) => {
          const named = isolated(cv.name);
          const goes = best
            ? t("finds.bestCv", { cv: named })
            : t("findJobs.start.cv", { cv: named });
          return (
            <LinkRow
              key={job.id}
              strong
              label={job.title}
              note={joined(job.company === "" ? [goes] : [job.company, goes], language)}
              hint={t("findJobs.start.changeOne", { title: isolated(job.title) })}
              disabled={off}
              onPress={() => setAbout(job.id)}
            />
          );
        })}
      </Card>
      {row === undefined ? null : (
        <PickCv {...{ row, cvs, onPick }} onClose={() => setAbout(undefined)} />
      )}
    </>
  );
}
