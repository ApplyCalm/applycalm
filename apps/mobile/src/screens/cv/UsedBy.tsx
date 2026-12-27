import type { PhoneCv } from "@applycalm/core/phone-link/cvs";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { useLink } from "../../use.ts";
import { useAfterInitial } from "../ApplicationRow.tsx";
import { ListedRow } from "../applications/ListedRow.tsx";
import { joined } from "../applications/rows.ts";

/** How many rows show at first, and how many more a press brings. */
const FIRST = 5;
const PART = 20;

/** The applications that used the CV, each as the list of applications has it. */
export function UsedBy({ used }: { readonly used: PhoneCv["usedBy"] }) {
  const { t } = useTranslation();
  const inset = useAfterInitial();
  const view = useLink();
  const [most, setMost] = useState(FIRST);
  if (used.length === 0 || view.state !== "paired") return null;
  const rows = joined(used.slice(0, most), { ...view, waiting: view.waiting ?? [] });
  return (
    <>
      <Card title={t("cvs.usedBy")} inset={inset}>
        {rows.map((row) => (
          <ListedRow key={row.application} row={row} time={undefined} />
        ))}
      </Card>
      {used.length > most ? (
        <Button label={t("applications.showMore")} onPress={() => setMost(most + PART)} />
      ) : null}
    </>
  );
}
