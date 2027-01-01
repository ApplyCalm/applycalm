// The applications of the other computer: those that wait for the person, those its agent works on,
// its waiting line, and all the others.
import { Button, Icon } from "@applycalm/ui";
import type { Listed } from "@applycalm/core/phone-side/application-list";
import { lineRows } from "@applycalm/core/phone-side/line-rows";
import type { Need } from "@applycalm/core/phone-side/needs";
import { working } from "@applycalm/core/phone-link/lock-screen";
import { needLines } from "@applycalm/core/phone-link/need-lines";
import type { TFunction } from "i18next";
import { CircleCheck, Clock, LoaderCircle } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PairedComputer } from "../../shared/other-computer.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { ReadFailed } from "../ReadFailed.tsx";
import { CARD } from "../workspace/Cards.tsx";
import { useHeld } from "./held.ts";
import { useOtherList } from "./other-now.ts";
import { lineWord, nameIn, needMark, needWord, standing } from "./other-words.ts";
import { OtherRow } from "./OtherRow.tsx";
import { ConnectionSaid } from "./Reached.tsx";

const WORKS = { icon: LoaderCircle, tone: "animate-spin text-link motion-reduce:animate-none" };
const IN_LINE = { icon: Clock, tone: "" };

/** How many of the others show before the person asks for all of them. */
const FIRST = 50;

interface PartProps {
  readonly title: string;
  readonly many: number;
  readonly children: ReactNode;
}

/** One kind of the applications, under its name and how many there are. */
function Part({ title, many, children }: PartProps) {
  const locale = useLocale();
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-baseline gap-2 text-heading font-medium">
        {title}
        <span className="text-small font-normal text-ink-muted tabular-nums">
          {count(many, locale)}
        </span>
      </h2>
      <ul className={`${CARD} flex flex-col divide-y divide-line`}>{children}</ul>
    </section>
  );
}

const says = (t: TFunction, need: Need) => needLines(need).map((line) => needWord(t, line));

function NeedsYou({ waiting }: { readonly waiting: readonly Need[] }) {
  const { t } = useTranslation();
  if (waiting.length === 0)
    return (
      <p className="flex items-start gap-2 text-body">
        <Icon icon={CircleCheck} className="mt-1 text-success" />
        {t("turn.empty.title")}
      </p>
    );
  return (
    <Part title={t("status.needsYou")} many={waiting.length}>
      {waiting.map((need, at) => (
        <OtherRow
          key={need.application}
          of={need}
          says={says(t, need)}
          mark={needMark(need)}
          main={at === 0}
        />
      ))}
    </Part>
  );
}

interface OthersProps {
  readonly rows: readonly Listed[];
  readonly title: string;
}

function Others({ rows, title }: OthersProps) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <div className="flex flex-col items-start gap-2 *:first:self-stretch">
      <Part title={title} many={rows.length}>
        {shown.map((row) => {
          const { says: word, mark } = standing(t, row);
          return <OtherRow key={row.application} of={row} says={[word]} mark={mark} />;
        })}
      </Part>
      {shown.length === rows.length ? null : (
        <Button onClick={() => setAll(true)}>{t("other.showAll")}</Button>
      )}
    </div>
  );
}

interface EveryProps {
  /** Those that stand in a part of their own above. */
  readonly above: ReadonlySet<string>;
  readonly view: PairedComputer;
  readonly list: ReturnType<typeof useOtherList>;
}

/** Every application that no part above holds, as the other computer's own list has them. */
function Everything({ above, view, list }: EveryProps) {
  const { t } = useTranslation();
  const computer = nameIn(t, view);
  const { rows, trouble, again } = list;
  const waits = useHeld(rows === undefined && trouble === undefined && view.connection === "open");
  const failed = trouble === "failed" || trouble === "updateComputer";
  return (
    <>
      {failed ? (
        <ReadFailed
          words={
            trouble === "failed"
              ? t("other.listFailed", { computer })
              : t("other.updateThere", { computer })
          }
          again={async () => again()}
        />
      ) : null}
      {waits ? (
        <p role="status" className="flex items-start gap-2 text-body text-ink-muted">
          <Icon
            icon={LoaderCircle}
            className="mt-1 animate-spin text-link motion-reduce:animate-none"
          />
          {t("other.listLoading")}
        </p>
      ) : null}
      <Others
        title={above.size === 0 ? t("other.all", { computer }) : t("other.rest", { computer })}
        rows={(rows ?? []).filter(({ application }) => !above.has(application))}
      />
    </>
  );
}

/** That there are no applications there, or were none as far as this computer knows. */
function NoneThere({ view, computer }: Pick<EveryProps, "view"> & { readonly computer: string }) {
  const { t } = useTranslation();
  const lost = useHeld(view.connection !== "open");
  return (
    <p className="text-body text-pretty text-ink-muted">
      {lost
        ? t("other.noApplicationsBefore", { computer })
        : t("other.noApplications", { computer })}
    </p>
  );
}

export function OtherLists({ view }: { readonly view: PairedComputer }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const list = useOtherList();
  const { waiting, line } = view;
  const computer = nameIn(t, view);
  if (waiting === undefined) return <ConnectionSaid view={view} over={false} />;
  const atWork = working({ waiting: [], ...view });
  const inLine = line === undefined ? [] : lineRows(line);
  const above = new Set([...waiting, ...atWork, ...inLine].map(({ application }) => application));
  if (above.size === 0 && list.rows?.length === 0 && list.trouble === undefined)
    return (
      <>
        <ConnectionSaid view={view} over />
        <NoneThere view={view} computer={computer} />
      </>
    );
  return (
    <>
      <p className="text-body text-pretty text-ink-muted">{t("other.about", { computer })}</p>
      <ConnectionSaid view={view} over />
      <NeedsYou waiting={waiting} />
      {atWork.length === 0 ? null : (
        <Part title={t("other.working")} many={atWork.length}>
          {atWork.map((one) => (
            <OtherRow key={one.application} of={one} says={[t("waiting.working")]} mark={WORKS} />
          ))}
        </Part>
      )}
      {inLine.length === 0 ? null : (
        <Part title={t("line.title")} many={inLine.length}>
          {inLine.map((row) => (
            <OtherRow
              key={row.application}
              of={row}
              says={[lineWord(t, row, locale)]}
              mark={IN_LINE}
            />
          ))}
        </Part>
      )}
      <Everything above={above} view={view} list={list} />
    </>
  );
}
