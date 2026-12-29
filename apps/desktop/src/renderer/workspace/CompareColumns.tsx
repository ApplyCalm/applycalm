// The two versions of a CV as two printed pages side by side, each under the model that wrote it
// (T3_FEATURES row 36).
import { Button } from "@applycalm/ui";
import { Check } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { CvPair, CvVersion } from "../../shared/two-models.ts";
import { count, isolated } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import type { FeedItem } from "../preview/model.ts";
import { runnerName } from "../settings/providers/provider-words.ts";
import { useMoved } from "./cv-keep.ts";
import { CvSheet } from "./CvSheet.tsx";
import { wordsOf } from "./live-agent.ts";
import { useModelNames } from "./use-model-names.ts";
import { changesOff, changesOn, versionCard } from "./version-card.ts";
import { sharedRows } from "./version-rows.ts";

type Pair = NonNullable<CvPair>;
type Which = "first" | "fork";

/** The number that tells a copy from the others for its job, at the end of the name it is given. */
const numberIn = (name: string | null) => /\((\d+)\)$/.exec(name ?? "")?.[1];

/** Where a version stands, seen from the application the person has open. */
function placeOf(t: TFunction, { fork }: Pair, which: Which, from: string): string {
  const inCopy = from === fork.id;
  if (which === "first") return inCopy ? t("twoModels.original") : t("twoModels.here");
  const number = numberIn(fork.name);
  if (number === undefined) return inCopy ? t("twoModels.hereCopy") : t("twoModels.copy");
  return inCopy
    ? t("twoModels.hereCopyNumbered", { number })
    : t("twoModels.copyNumbered", { number });
}

interface ColumnProps {
  /** Which of the two columns it stands in, as the ground under both already fills their cells. */
  readonly at: 1 | 2;
  readonly version: CvVersion;
  readonly item: Extract<FeedItem, { kind: "cv" }>;
  readonly rows: readonly number[];
  readonly model: string | undefined;
  readonly place: string;
  readonly busy: boolean;
  /** Why this version can't be kept now, if so. */
  readonly refused?: string | undefined;
  readonly onKeep: (event: Event) => void;
}

/** One version: its model, where it stands, the button that keeps it, and the CV with its marks. */
function Column(props: ColumnProps) {
  const { at, version, item, rows, model = props.place, place, busy, refused, onKeep } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const changes = changesOn(item);
  const { agent } = version;
  const runner = agent && runnerName(t, wordsOf(agent));
  return (
    <section
      aria-label={t("twoModels.versionNamed", { model: isolated(model), place })}
      style={{ gridRow: "1 / -1", gridColumn: at }}
      className="grid min-w-0 grid-rows-subgrid"
    >
      {/* Stays in sight as the person reads down the two, and hides the page that passes under it. */}
      <div className="sticky -top-1 z-10 flex flex-col gap-1 self-start bg-raised px-3 pt-1 pb-2 text-small text-ink-muted">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-body font-medium text-ink wrap-anywhere">
              <bdi>{model}</bdi>
            </h3>
            {runner === null ? null : (
              <p className="wrap-anywhere">
                <bdi>{runner}</bdi>
              </p>
            )}
          </div>
          <Button
            size="small"
            icon={Check}
            aria-label={t("twoModels.keepNamed", { model: isolated(model), place })}
            disabled={busy || refused !== undefined}
            className="disabled:bg-sunken disabled:text-ink-muted"
            onClick={(event) => onKeep(event.nativeEvent)}
          >
            {t("twoModels.keep")}
          </Button>
        </div>
        <p className="flex flex-wrap items-center gap-x-2">
          {model === place ? null : <span>{place}</span>}
          <span>{t("twoModels.changes", { count: changes, n: count(changes, locale) })}</span>
        </p>
        {refused === undefined ? null : <p className="text-pretty">{refused}</p>}
      </div>
      <CvSheet item={item} settled="compared" rows={rows} />
    </section>
  );
}

interface ColumnsProps {
  readonly pair: Pair;
  /** The application the person has open, either of the two. */
  readonly application: string;
  readonly busy: boolean;
  /** Why the copy's version can't be kept now, if so. */
  readonly refused: string | undefined;
  /** `off` holds the changes that are off in the copy's version, as the person reads it. */
  readonly onKeep: (asked: { kept: Which; off: readonly number[] }, event: Event) => void;
}

export function CompareColumns({ pair, application, busy, refused, onKeep }: ColumnsProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { first, fork } = pair;
  const items = {
    first: versionCard(first, useMoved(first.id, first.proposal), language),
    fork: versionCard(fork, useMoved(fork.id, fork.proposal), language),
  };
  const headings = ({ sections }: typeof items.first) => sections.map(({ heading }) => heading);
  const rows = sharedRows(headings(items.first), headings(items.fork));
  const models = useModelNames([first, fork].flatMap(({ agent }) => agent ?? []));
  const columnOf = (which: Which) => ({
    version: pair[which],
    item: items[which],
    rows: rows[which],
    model: pair[which].agent ? models.ranOn(pair[which].agent) : undefined,
    place: placeOf(t, pair, which, application),
    busy,
    onKeep: (event: Event) => onKeep({ kept: which, off: changesOff(items.fork) }, event),
  });
  return (
    <div
      // The heads, the name over each CV, and a row for each section either of them has.
      style={{ gridTemplateRows: `repeat(${rows.count + 2}, auto)` }}
      className="me-2 grid grid-cols-2"
    >
      <div
        aria-hidden
        data-part="ground"
        style={{ gridRow: "2 / -1", gridColumn: "1 / -1" }}
        className="rounded-card bg-sunken"
      />
      <Column at={1} {...columnOf("first")} />
      <Column at={2} {...columnOf("fork")} refused={refused} />
    </div>
  );
}
