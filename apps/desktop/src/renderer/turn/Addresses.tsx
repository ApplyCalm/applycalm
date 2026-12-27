// The addresses that wait for a yes: those a page of the chosen job led to, which one press can
// confirm together once ticked, and apart from them each one that a fact speaks against.
import { Button, Icon } from "@applycalm/ui";
import { ShieldCheck, TriangleAlert } from "lucide-react";
import { type MouseEvent, type ReactNode, useCallback, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { useLocale } from "../i18n.ts";
import type { SettingsState } from "../use-settings.ts";
import { keepClear } from "../workspace/second-click.ts";
import { type AddressJob, AddressRow, Doubts } from "./AddressRow.tsx";
import { type AskedAt, changedSince, tickedIn, toggled, unticked } from "./address-ticks.ts";
import { TurnJob } from "./TurnJob.tsx";
import type { SiteAnswers } from "./use-site-answers.ts";

interface GroupProps {
  readonly heading: string;
  readonly hint?: string;
  readonly closely?: true;
  readonly rows: readonly AddressJob[];
  readonly children: ReactNode;
  readonly foot?: ReactNode;
}

/** One card of addresses under its heading. One to check closely has a mark and an edge of its own. */
function Group({ heading, hint, closely, rows, children, foot }: GroupProps) {
  const id = useId();
  if (rows.length === 0) return null;
  return (
    <section
      aria-labelledby={id}
      data-part={closely ? "check-closely" : "reached"}
      className={`@container rounded-card border bg-raised ${closely ? "border-attention" : "border-line"}`}
    >
      <div className="border-b border-line px-4 py-3">
        <h3 id={id} className="flex items-center gap-2 text-body font-medium">
          {closely ? <Icon icon={TriangleAlert} className="text-attention" /> : null}
          {heading}
        </h3>
        {hint === undefined ? null : (
          <p className="mt-1 text-small text-pretty text-ink-muted">{hint}</p>
        )}
      </div>
      <div className="flex flex-col divide-y divide-line *:px-4 *:py-3">{children}</div>
      {foot}
    </section>
  );
}

/**
 * A press that takes its row away, where the next address then comes up. The second click of a double
 * click must not answer for that one unread.
 */
const oncePressed = (answer: () => void) => (event: MouseEvent<HTMLElement>) => {
  // A key presses the button that has the focus, and none that came up in its place.
  if (event.detail !== 0) keepClear(event.currentTarget.getBoundingClientRect());
  answer();
};

interface ConfirmProps {
  readonly ticked: readonly WaitingJob[];
  readonly answers: SiteAnswers;
}

/** The one press for every ticked address, which says how many those are. */
function Confirm({ ticked, answers: { sending, answer } }: ConfirmProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const many = ticked.length;
  const words =
    many === 0 ? t("turn.confirmNone") : t("turn.confirm", { count: many, n: count(many, locale) });
  return (
    <div className="flex justify-end border-t border-line px-4 py-3">
      <Button
        kind="main"
        icon={ShieldCheck}
        disabled={many === 0}
        aria-busy={sending}
        aria-disabled={sending}
        onClick={sending ? undefined : oncePressed(() => answer(ticked, true))}
      >
        {sending ? t("turn.confirming") : words}
      </Button>
    </div>
  );
}

const isPlain = (row: WaitingJob): row is AddressJob => row.asked?.kind === "site";

interface AddressesProps {
  readonly rows: readonly WaitingJob[];
  readonly answers: SiteAnswers;
  /** Opens the page of one beside the list. False when it did not open. */
  readonly open: (row: WaitingJob) => Promise<boolean>;
  readonly state: SettingsState;
  readonly ticking: ReturnType<typeof useTicks>;
}

export function useTicks() {
  const [ticks, setTicks] = useState<AskedAt>(new Map());
  const drop = useCallback(
    (rows: readonly WaitingJob[]) => setTicks((now) => unticked(now, rows)),
    [],
  );
  return { ticks, turn: (row: WaitingJob) => setTicks((now) => toggled(now, row)), drop };
}

interface OneProps extends Omit<AddressesProps, "rows" | "state"> {
  readonly row: AddressJob;
}

/** One address that can go with others in one yes. */
function Reached({ row, answers, open, ticking: { ticks, turn } }: OneProps) {
  const on = tickedIn([row], ticks).length > 0;
  return (
    <AddressRow
      row={row}
      changed={changedSince(row, ticks)}
      busy={answers.sending}
      open={() => open(row)}
      tick={{ on, turn: () => turn(row) }}
      answers={<Refuse row={row} answers={answers} />}
    />
  );
}

/** One with a fact against it, which takes a yes of its own under the facts. */
function Doubtful({ row, answers, open, ticking: { ticks } }: OneProps) {
  const { t } = useTranslation();
  const { sending, answer } = answers;
  return (
    <AddressRow
      row={row}
      changed={changedSince(row, ticks)}
      busy={sending}
      open={() => open(row)}
      answers={
        <>
          <Refuse row={row} answers={answers} />
          <Button
            size="small"
            icon={ShieldCheck}
            aria-disabled={sending}
            onClick={oncePressed(() => answer([row], true))}
          >
            {t("site.confirm")}
          </Button>
        </>
      }
    >
      <Doubts row={row} />
    </AddressRow>
  );
}

function Refuse({ row, answers }: Pick<OneProps, "row" | "answers">) {
  const { t } = useTranslation();
  const { sending, answer } = answers;
  return (
    <Button size="small" aria-disabled={sending} onClick={oncePressed(() => answer([row], false))}>
      {t("site.reject")}
    </Button>
  );
}

export function Addresses({ rows, state, ...rest }: AddressesProps) {
  const { t } = useTranslation();
  const plain = rows.filter(isPlain);
  const doubtful = plain.filter(({ asked }) => asked.doubts.length > 0);
  const reached = plain.filter(({ asked }) => asked.doubts.length === 0);
  const ticked = tickedIn(reached, rest.ticking.ticks);
  return (
    <>
      <Group closely heading={t("turn.check", { count: doubtful.length })} rows={doubtful}>
        {doubtful.map((row) => (
          <Doubtful key={row.id} row={row} {...rest} />
        ))}
      </Group>
      <Group
        heading={t("turn.reached")}
        hint={t("turn.reachedHint")}
        rows={reached}
        foot={<Confirm ticked={ticked} answers={rest.answers} />}
      >
        {reached.map((row) => (
          <Reached key={row.id} row={row} {...rest} />
        ))}
      </Group>
      {/* A job board, a portal or a frame asks something else, so each keeps its own card. */}
      {rows
        .filter((row) => !isPlain(row))
        .map((row) => (
          <TurnJob key={row.id} row={row} kind="addresses" state={state} open={rest.open} />
        ))}
    </>
  );
}
