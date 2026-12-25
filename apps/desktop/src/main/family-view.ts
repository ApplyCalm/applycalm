// What the page shows of the applications kept for one job (forks.ts): the others, what holds this
// one back beside them, and whether its CV can go back to the one it came from.
import { AT_WORK } from "@applycalm/core/applications";
import { bringBackOf, broughtTo } from "@applycalm/core/bring-back";
import { familyOf, type Member, noticeOf } from "@applycalm/core/fork-hold";
import { canChooseAnother } from "@applycalm/core/forks";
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
const shownNotice = (
  family: readonly Member[],
  own: Member,
  runs: readonly StoredRun[],
  busy: Busy,
) =>
  Effect.gen(function* () {
    const notice = noticeOf(family, own.id, runs, busy(own.id));
    if (notice === undefined || !AT_WORK.includes(own.status)) return undefined;
    if (yield* closedBeforeApplying(own.id)) return undefined;
    // The form is asked for once nothing else waits, so the question comes at its own time.
    if (notice.sent.length === 0 && !notice.form) return undefined;
    const sent = notice.sent.map(({ id: of, state }) => ({
      id: of === null ? null : String(of),
      state,
    }));
    return { ...notice, sent } satisfies ForkNotice;
  });

/** What the Workspace shows of the family of `id`, where `busy` says which have a turn at work. */
export const familyView = (id: number, busy: Busy) =>
  Effect.gen(function* () {
    const family = yield* familyOf(id);
    const own = family.find((member) => member.id === id);
    if (own === undefined) return undefined;
    const runs = yield* runsOf(id);
    const notice = yield* shownNotice(family, own, runs, busy);
    const back = AT_WORK.includes(own.status) ? yield* bringBackOf(id) : undefined;
    const refused = back && (busy(back.origin.id) ? "working" : back.refused);
    const brought = yield* broughtTo(id, runs);
    const another = yield* canChooseAnother(family, id, runs);
    const view: Family = {
      ...shown(family, own),
      ...(notice === undefined ? {} : { notice }),
      ...(back === undefined
        ? {}
        : { bringBack: { to: String(back.origin.id), ...(refused ? { refused } : {}) } }),
      ...(another && !busy(id) ? { chooseAnother: true } : {}),
      ...(brought === undefined || busy(id) ? {} : { brought: { from: String(brought.fork) } }),
    };
    return view;
  });
