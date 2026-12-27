import type { PhoneCv } from "@applycalm/core/phone-link/cvs";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Words } from "../../parts/Words.tsx";
import type { Language } from "../../languages.ts";
import { useLanguage } from "../../theme/look.tsx";
import { useLink } from "../../use.ts";
import { LOCALE } from "../../when.ts";
import { useAfterInitial } from "../ApplicationRow.tsx";
import { ListedRow } from "../applications/ListedRow.tsx";
import { joined } from "../applications/rows.ts";

/** A number as the app writes it in `language`. */
const count = (number: number, language: Language) =>
  new Intl.NumberFormat(LOCALE[language]).format(number);

/** How many rows show at first, and how many more a press brings. */
const FIRST = 5;
const PART = 20;

/** The applications that used the CV, each as the list of applications has it. */
export function UsedBy({ used }: { readonly used: PhoneCv["usedBy"] }) {
  const { t } = useTranslation();
  const inset = useAfterInitial();
  const view = useLink();
  const language = useLanguage();
  const [most, setMost] = useState(FIRST);
  const { applications, total, more } = used;
  if (applications.length === 0 || view.state !== "paired") return null;
  const rows = joined(applications.slice(0, most), { ...view, waiting: view.waiting ?? [] });
  return (
    <>
      <Card title={t("cvs.usedBy")} inset={inset}>
        {rows.map((row) => (
          <ListedRow key={row.application} row={row} time={undefined} />
        ))}
      </Card>
      {applications.length > most ? (
        <Button label={t("applications.showMore")} onPress={() => setMost(most + PART)} />
      ) : null}
      {more ? (
        <Outside>
          <Words size="meta" tone="inkMuted">
            {t("cvs.usedMore", {
              shown: count(applications.length, language),
              total: count(total, language),
            })}
          </Words>
        </Outside>
      ) : null}
    </>
  );
}
