// The words of the waiting line, for the sidebar and the open application.
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { count, isolated, type Locale } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "./frame-data.ts";
import type { LineJobs, LineRow } from "./line-rows.ts";
import { agentName, providerName } from "../settings/providers/provider-words.ts";
import { whenWords } from "../when-words.ts";
import type { NamedAgent } from "../../shared/job.ts";
import { providerOf } from "../../shared/providers.ts";
import type { LineRest, SignInRest } from "../../shared/waiting-line.ts";

/** The applications whose names the line says. */
export function useLineJobs(): LineJobs {
  const { workingOn, settled = [], unread = new Map() } = useFrameData();
  return { jobs: [...workingOn, ...settled], unread };
}

type Said = Pick<LineRow, "why" | "room" | "rests" | "after" | "place" | "next">;

/** Whether an agent runs on a key its provider's page takes, and has no sign-in of its own. */
export const takesKey = ({ pi, openCode }: NamedAgent): boolean => pi === true || openCode === true;

/** An agent's name, whose provider's part never breaks over two lines. */
function unbroken(t: TFunction, agent: NamedAgent): string {
  const provider = providerName(t, providerOf(agent));
  return agentName(t, agent).replace(provider, provider.replaceAll(" ", "\u00A0"));
}

/** What a row says that waits for a sign-in, or for a key. */
function signInReason(t: TFunction, agent: NamedAgent): string {
  const name = unbroken(t, agent);
  return takesKey(agent) ? t("line.waitsForKey", { name }) : t("line.waitsForSignIn", { name });
}

/** The same in whole sentences. */
function signInWords(t: TFunction, { agent, trying }: SignInRest): string {
  const name = unbroken(t, agent);
  if (takesKey(agent)) return trying ? t("line.noKeyTried", { name }) : t("line.noKey", { name });
  return trying ? t("line.signedOutTried", { name }) : t("line.signedOut", { name });
}

function restWords(t: TFunction, rest: LineRest, locale: Locale): string {
  if ("signedOut" in rest) return signInWords(t, rest);
  const name = unbroken(t, rest.agent);
  if (rest.trying === true) return t("line.restsTried", { name });
  const { when } = whenWords(t, new Date(rest.at), new Date(), locale);
  return rest.told ? t("line.rests", { name, when }) : t("line.restsUnknown", { name, when });
}

export function useLineWords() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { line } = useFrameData();
  const pages = line?.pages ?? 0;
  const placeOf = (place: number) => {
    const total = count(line?.entries.length ?? place, locale);
    return t("line.placeOf", { place: count(place, locale), total });
  };
  return {
    accountName: (agent: NamedAgent): string => unbroken(t, agent),
    /** What an application waits for. */
    reason: ({ why, room, rests, after, place, next }: Said): string => {
      if (why === "restart") return t("line.notStarted");
      if (why === "forms" || !room) return t("line.waitsForRoom");
      if (rests !== undefined)
        return "signedOut" in rests ? signInReason(t, rests.agent) : t("line.waitsForLimit");
      if (why === "site")
        return after === undefined
          ? t("line.waitsForSiteOther")
          : t("line.waitsForSite", { name: isolated(after) });
      if (after !== undefined) return t("line.startsAfter", { name: isolated(after) });
      if (next === true) return t("line.next");
      if (place === undefined) return t("line.waits");
      return placeOf(place);
    },
    /** The same in a whole sentence, where the reason alone leaves something to ask. */
    longer: ({ why, room, rests, after, next }: Said): string | undefined => {
      if (!room || rests !== undefined) return undefined;
      if (why === "site")
        return after === undefined
          ? t("line.siteWhyOther")
          : t("line.siteWhy", { name: isolated(after) });
      return next === true ? t("line.nextWhy") : undefined;
    },
    /** Where the application `id` stands in the line, or nothing while it waits there alone. */
    place: (id: string): string | undefined => {
      const at = line?.entries.findIndex(({ application }) => application === id) ?? -1;
      return at === -1 || line?.entries.length === 1 ? undefined : placeOf(at + 1);
    },
    /** Whose usage limit or sign-in those in the line wait for, and when the line goes on. */
    rest: (one: LineRest): string => restWords(t, one, locale),
    /** Why there is no room, with what makes some. */
    noRoom: t("line.noRoom", { count: pages, pages: count(pages, locale) }),
    /** What a press that starts it does, or why it is off. */
    startHint: ({ room, starts, rests }: Pick<LineRow, "room" | "starts" | "rests">): string => {
      if (!room) return t("line.waitsForRoom");
      if (rests !== undefined && "signedOut" in rests) return signInReason(t, rests.agent);
      if (starts === undefined) return t("line.isFirst");
      return starts === "now" ? t("line.start") : t("line.nextHint");
    },
    /** The button that starts it, and the same for a row, which names its application. */
    startNames: ({
      role,
      starts,
    }: Pick<LineRow, "role" | "starts">): { readonly name: string; readonly ofRow: string } => {
      if (starts === "front")
        return { name: t("line.toFront"), ofRow: t("line.toFrontRole", { role }) };
      if (starts === "next")
        return { name: t("line.startNext"), ofRow: t("line.startRoleNext", { role }) };
      return { name: t("line.start"), ofRow: t("line.startRole", { role }) };
    },
  };
}
