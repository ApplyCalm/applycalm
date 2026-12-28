// One address on Your turn: whose it should be, where it leads, and the way to look at it first.
import { CheckboxField, Icon } from "@applycalm/ui";
import { TriangleAlert } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { isolated } from "../format.ts";
import { OpenPage } from "../workspace/OpenAskedSite.tsx";
import type { AddressDoubt, AskedAddress } from "./address-doubts.ts";

/** A waiting application whose address is known. */
export interface AddressJob extends WaitingJob {
  readonly asked: AskedAddress;
}

/** The facts that speak against an address, each on a line of its own. */
export function Doubts({ row }: { readonly row: AddressJob }) {
  const { t } = useTranslation();
  const words: Record<AddressDoubt, string> = {
    takenBack: t("turn.doubts.takenBack"),
    refused: t("turn.doubts.refused"),
    found: t("turn.doubts.found"),
    notLinked: t("turn.doubts.notLinked"),
    notKnown: t("turn.doubts.notKnown"),
    noName: t("turn.doubts.noName", { company: isolated(row.company) }),
    notCompared: t("turn.doubts.notCompared", { company: isolated(row.company) }),
    noEmployer: t("turn.doubts.noEmployer"),
  };
  return (
    <ul className="flex flex-col gap-1">
      {row.asked.doubts.map((doubt) => (
        <li key={doubt} className="flex items-start gap-2 text-body">
          <Icon icon={TriangleAlert} className="mt-1 text-attention" />
          <span className="min-w-0 text-pretty wrap-anywhere">{words[doubt]}</span>
        </li>
      ))}
    </ul>
  );
}

interface AddressRowProps {
  readonly row: AddressJob;
  /** The tick, or undefined where the address takes a yes of its own. */
  readonly tick?: { readonly on: boolean; readonly turn: () => void } | undefined;
  /** The person ticked another address of this application before. */
  readonly changed: boolean;
  /** Its page is open beside the list, or a notification led to it. */
  readonly on: "page" | "seen" | undefined;
  /** The answer to an earlier press is on its way. */
  readonly busy: boolean;
  readonly open: () => Promise<boolean>;
  /** What the person can answer about this one alone. */
  readonly answers: ReactNode;
  /** The reasons to look twice. */
  readonly children?: ReactNode;
}

interface WhoseProps extends Pick<AddressRowProps, "row" | "tick" | "busy"> {
  /** The ids of the name and of the host, which a screen reader hears with the buttons. */
  readonly job: string;
  readonly host: string;
}

type WhereProps = Pick<AddressRowProps, "row" | "changed"> & Pick<WhoseProps, "host">;

/** Whose form it should be, as the tick's own words where the address has one. */
function Whose({ row, tick, busy, job, host }: WhoseProps) {
  const { company, role } = row;
  const name = (
    <span id={job} className="wrap-anywhere">
      <bdi className="text-body font-medium">{company === "" ? role : company}</bdi>
      {company === "" ? null : (
        <span className="block text-small text-ink-muted">
          <bdi>{role}</bdi>
        </span>
      )}
    </span>
  );
  return tick === undefined ? (
    name
  ) : (
    <CheckboxField
      label={name}
      checked={tick.on}
      disabled={busy}
      describedBy={host}
      onCheckedChange={tick.turn}
    />
  );
}

/** The host whole and the address of the form under it, so nothing of either hides. */
function Where({ row, changed, host }: WhereProps) {
  const { t } = useTranslation();
  const { asked } = row;
  return (
    <>
      <p id={host} className="text-body break-all">
        <bdi>{asked.domain}</bdi>
      </p>
      <p dir="ltr" className="text-small break-all text-ink-muted rtl:text-end">
        {asked.address}
      </p>
      {asked.ashby ? <p className="mt-1 text-small text-pretty">{t("site.ashby")}</p> : null}
      {changed ? (
        <p role="status" className="mt-1 text-small text-pretty text-attention">
          {t("turn.changed")}
        </p>
      ) : null}
    </>
  );
}

const BESIDE = "flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:gap-4";

/**
 * One line where it fits: whose it is, where it leads and what the person can do. A narrow pane has
 * them under each other, clear of the tick's box.
 */
export function AddressRow(props: AddressRowProps) {
  const { row, tick, changed, on, busy, open, answers, children } = props;
  const [job, host] = [useId(), useId()];
  const inset = tick === undefined ? "" : "ps-6 @2xl:ps-0";
  const actions = (
    <div data-kept="" className={`flex flex-wrap items-center gap-2 ${inset}`}>
      <OpenPage open={open} describedBy={job} />
      {answers}
    </div>
  );
  return (
    <div
      role="group"
      aria-labelledby={job}
      data-part="address"
      data-application={row.id}
      data-kept={row.asked.at}
      aria-current={on === "page" ? "true" : undefined}
      tabIndex={-1}
      className={`flex flex-col gap-3 outline-none ${on === undefined ? "" : "bg-lit"}`}
    >
      <div className={BESIDE}>
        <div className="min-w-0 @2xl:flex-1">
          <Whose {...{ row, tick, busy, job, host }} />
        </div>
        <div className={`min-w-0 @2xl:flex-2 ${inset}`}>
          <Where {...{ row, changed, host }} />
        </div>
        {children === undefined ? actions : null}
      </div>
      {children === undefined ? null : (
        <div className={BESIDE}>
          <div className="min-w-0 @2xl:flex-1">{children}</div>
          {actions}
        </div>
      )}
    </div>
  );
}
