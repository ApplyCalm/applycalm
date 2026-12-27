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
    found: t("turn.doubts.found"),
    notLinked: t("turn.doubts.notLinked"),
    notKnown: t("turn.doubts.notKnown"),
    noName: t("turn.doubts.noName", { company: isolated(row.company) }),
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
  /** The answer to an earlier press is on its way. */
  readonly busy: boolean;
  readonly open: () => Promise<boolean>;
  /** What the person can answer about this one alone. */
  readonly answers: ReactNode;
  /** The reasons to look twice. */
  readonly children?: ReactNode;
}

/** The host whole and the address of the form under it, so nothing of either hides. */
export function AddressRow(props: AddressRowProps) {
  const { row, tick, changed, busy, open, answers, children } = props;
  const { t } = useTranslation();
  const { asked, company, role } = row;
  const [job, host] = [useId(), useId()];
  const name = (
    <span id={job} className="wrap-anywhere">
      <bdi className="text-body font-medium">{company === "" ? role : company}</bdi>
      {company === "" ? null : <bdi className="block text-small text-ink-muted">{role}</bdi>}
    </span>
  );
  return (
    <div
      role="group"
      aria-labelledby={job}
      data-part="address"
      data-application={row.id}
      className="flex flex-col gap-2"
    >
      {tick === undefined ? (
        name
      ) : (
        <CheckboxField
          label={name}
          checked={tick.on}
          disabled={busy}
          describedBy={host}
          onCheckedChange={tick.turn}
        />
      )}
      {/* Under the name, clear of the box. */}
      <div className={`flex flex-col gap-2 ${tick === undefined ? "" : "ps-6"}`}>
        <p id={host} className="text-body font-medium break-all">
          <bdi>{asked.domain}</bdi>
        </p>
        <p dir="ltr" className="text-small break-all text-ink-muted rtl:text-end">
          {asked.address}
        </p>
        {children}
        {asked.ashby ? <p className="text-small text-pretty">{t("site.ashby")}</p> : null}
        {changed ? (
          <p role="status" className="text-small text-attention">
            {t("turn.changed")}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <OpenPage open={open} describedBy={job} />
          {answers}
        </div>
      </div>
    </div>
  );
}
