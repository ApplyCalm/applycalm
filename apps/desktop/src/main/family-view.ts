// What the page shows of the applications kept for one job (forks.ts): the others, what holds this
// one back beside them, and whether its CV can go back to the one it came from.
import { AT_WORK } from "@applycalm/core/applications";
import { bringBackOf, broughtTo } from "@applycalm/core/bring-back";
import { twoVersions } from "@applycalm/core/compare-cvs";
import { familyOf, isShown, type Member, noticeOf } from "@applycalm/core/fork-hold";
import { canChooseAnother } from "@applycalm/core/forks";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { runsOf, type StoredRun } from "@applycalm/core/runs";
import { Effect } from "effect";
import type { Family, FamilyMember, ForkNotice } from "../shared/forks.ts";
import { listedStatus } from "./listed-status.ts";

const isFork = ({ id, family }: Member) => family !== id;

const memberOf = (member: Member) =>
  ({
    id: String(member.id),
    name: member.name ?? member.role,
    company: member.company,
    status: listedStatus(member.status),
    cv: member.cv,
    sent: member.sent,
    cameFrom: member.cameFrom === null ? null : String(member.cameFrom),
    addedAt: member.addedAt,
    ...(isFork(member) ? { fork: true as const } : {}),
  }) satisfies FamilyMember;

const shown = (family: readonly Member[], own: Member): Pick<Family, "members" | "fork"> => ({
  members: family.map(memberOf),
  fork: isFork(own),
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
    if (!isShown(notice)) return undefined;
    const sent = notice.sent.map(({ id: of, state }) => ({
      id: of === null ? null : String(of),
      state,
    }));
    return { ...notice, sent } satisfies ForkNotice;
  });

/** How the version of the other of two models stands, once the one of `id` is made. */
const comparedWith = (id: number, busy: Busy) =>
  Effect.gen(function* () {
    const two = yield* twoVersions(id);
    if (two === undefined) return undefined;
    const [own, other] = two.first.id === id ? [two.first, two.fork] : [two.fork, two.first];
    if (own.made === "due") return undefined;
    const due = busy(other.id) ? "making" : "waiting";
    return { with: String(other.id), state: other.made === "due" ? due : "ready" } as const;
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
    const compare = yield* comparedWith(id, busy);
    const view: Family = {
      ...shown(family, own),
      ...(notice === undefined ? {} : { notice }),
      ...(back === undefined
        ? {}
        : { bringBack: { to: String(back.origin.id), ...(refused ? { refused } : {}) } }),
      ...(another && !busy(id) ? { chooseAnother: true } : {}),
      ...(brought === undefined || busy(id) ? {} : { brought: { from: String(brought.fork) } }),
      ...(compare === undefined ? {} : { compare }),
    };
    return view;
  });
