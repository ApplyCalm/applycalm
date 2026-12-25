// What the page shows of the applications kept for one job (forks.ts): the others, what holds this
// one back beside them, and whether its CV can go back to the one it came from.
import { AT_WORK } from "@applycalm/core/applications";
import { bringBackOf, broughtIn } from "@applycalm/core/bring-back";
import { familyOf, holdOf, type Member, siteWaits } from "@applycalm/core/fork-hold";
import { canChooseAnother } from "@applycalm/core/forks";
import { cvStep } from "@applycalm/core/page-waits";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { runsOf, type StoredRun } from "@applycalm/core/runs";
import { Effect } from "effect";
import type { Family, FamilyMember, ForkNotice } from "../shared/forks.ts";
import { listedStatus } from "./listed-status.ts";

const memberOf = ({ id, company, role, name, status, cv, sent, cameFrom }: Member) =>
  ({
    id: String(id),
    name: name ?? role,
    company,
    status: listedStatus(status),
    cv,
    sent,
    cameFrom: cameFrom === null ? null : String(cameFrom),
  }) satisfies FamilyMember;

const shown = (family: readonly Member[], own: Member): Pick<Family, "members" | "fork"> => ({
  members: family.map(memberOf),
  fork: own.family !== own.id,
});

/** The applications for the job of `id`, or undefined when it never had a fork or was one. */
export const membersView = (id: number) =>
  Effect.gen(function* () {
    const family = yield* familyOf(id);
    const own = family.find((member) => member.id === id);
    return own === undefined ? undefined : shown(family, own);
  });

type Busy = (application: number) => boolean;

/** What the person reads before `own` goes on, while its agent could. */
const noticeOf = (family: readonly Member[], own: Member, runs: readonly StoredRun[], busy: Busy) =>
  Effect.gen(function* () {
    const hold = holdOf(family, own.id);
    if (hold === undefined || !AT_WORK.includes(own.status)) return undefined;
    if (yield* closedBeforeApplying(own.id)) return undefined;
    // The form is asked for once nothing else waits, so the question comes at its own time.
    const form = hold.form && cvStep(runs) === "approved" && !siteWaits(runs) && !busy(own.id);
    if (hold.sent.length === 0 && !form) return undefined;
    const sent = hold.sent.map(({ id, state }) => ({ id: id === null ? null : String(id), state }));
    return { sent, form, key: hold.key } satisfies ForkNotice;
  });

/** What the Workspace shows of the family of `id`, where `busy` says which have a turn at work. */
export const familyView = (id: number, busy: Busy) =>
  Effect.gen(function* () {
    const family = yield* familyOf(id);
    const own = family.find((member) => member.id === id);
    if (own === undefined) return undefined;
    const runs = yield* runsOf(id);
    const notice = yield* noticeOf(family, own, runs, busy);
    const back = AT_WORK.includes(own.status) ? yield* bringBackOf(id) : undefined;
    const refused = back && (busy(back.origin.id) ? "working" : back.refused);
    const brought = broughtIn(runs);
    const view: Family = {
      ...shown(family, own),
      ...(notice === undefined ? {} : { notice }),
      ...(back === undefined
        ? {}
        : { bringBack: { to: String(back.origin.id), ...(refused ? { refused } : {}) } }),
      ...(canChooseAnother(family, id, runs) && !busy(id) ? { chooseAnother: true } : {}),
      ...(brought === undefined ? {} : { brought: { from: String(brought.fork) } }),
    };
    return view;
  });
