// Where Your turn is, what it shows there, and where the rest of the app leads what waits.
import { kindOf, TURN_KINDS, type TurnKind, type WaitingJob } from "../frame/waiting-now.ts";

const TURN_ROUTE = "applications/turn";
/** Before an application's id, it names the row of an address and not its page. */
const SEE = "see";

/** The address of the page, of one of its places, or of an application there. */
export const turnRoute = (kind?: TurnKind, id?: string): string =>
  [TURN_ROUTE, kind, id].filter((part) => part !== undefined).join("/");

export interface TurnPlace {
  readonly kind?: TurnKind;
  /** The application there. Among the addresses, it is the one whose page is open. */
  readonly id?: string;
  /** The application whose address a notification leads to, with no page open. */
  readonly see?: string;
}

/** What `route` asks of the page, or undefined for a route of another page. */
export function turnInRoute(route: string): TurnPlace | undefined {
  if (route !== TURN_ROUTE && !route.startsWith(`${TURN_ROUTE}/`)) return undefined;
  const [named, ...rest] = route.slice(TURN_ROUTE.length + 1).split("/");
  const kind = TURN_KINDS.find((one) => one === named);
  if (kind === undefined) return {};
  const sees = kind === "addresses" && rest[0] === SEE;
  const id = sees ? rest[1] : rest[0];
  if (id === undefined || !/^\d{1,9}$/.test(id)) return { kind };
  return sees ? { kind, see: id } : { kind, id };
}

/** Where what waits opens: the page while several do, or the one application that does. */
export function waitingRoute(waiting: readonly WaitingJob[]): string | undefined {
  const [first] = waiting;
  if (first === undefined) return undefined;
  return waiting.length === 1 ? `workspace/${first.id}` : turnRoute();
}

/**
 * Where `application` opens: its place on the page while others wait too, or itself. What another
 * step needs is in the application alone.
 */
export function placeOf(waiting: readonly WaitingJob[], application: string): string {
  const own = waiting.find(({ id }) => id === application);
  if (own === undefined || waiting.length === 1) return `workspace/${application}`;
  const kind = kindOf(own);
  if (kind === "rest") return `workspace/${application}`;
  // Its id alone would open that site, which nobody pressed for.
  return kind === "addresses"
    ? `${turnRoute(kind)}/${SEE}/${application}`
    : turnRoute(kind, application);
}

/** What waits beside `application`, which the person just finished. */
export const nextStep = (waiting: readonly WaitingJob[], application: string): string | undefined =>
  waitingRoute(waiting.filter(({ id }) => id !== application));

/** The place to show: `asked` while something waits there, or the next one with something. */
export function placeShown(
  asked: TurnKind | undefined,
  waiting: readonly WaitingJob[],
): TurnKind | undefined {
  const full = new Set(waiting.map(kindOf));
  const from = asked === undefined ? 0 : TURN_KINDS.indexOf(asked);
  const order = [...TURN_KINDS.slice(from), ...TURN_KINDS.slice(0, from)];
  return order.find((kind) => full.has(kind));
}

/**
 * What led the person to `place`, as one word: another place or application, or one more press of a
 * notification for the same. The page of an address opens and closes beside the same list.
 */
export const askOf = ({ kind, id, see }: TurnPlace, press: number): string =>
  [press, kind, kind === "addresses" ? see : id].join(" ");

/** What a part of the page shows, and what led the person there. */
export interface Since<T> {
  readonly ask: string;
  readonly shown: T;
}

/** What stays on show: what the person went on to since `ask`, or `to`, where a new one leads. */
export const shownSince = <T>(last: Since<T>, ask: string, to: T): T =>
  last.ask === ask ? last.shown : to;

/** The application in hand, and its place among the others of its kind. */
export interface InHand {
  readonly id: string;
  readonly at: number;
}

/** The application to show: the one in hand while it waits, or the one that took its place. */
export function rowShown(
  rows: readonly Pick<WaitingJob, "id">[],
  last: InHand | undefined,
): InHand | undefined {
  const same = rows.findIndex(({ id }) => id === last?.id);
  const at = same === -1 ? Math.min(last?.at ?? 0, rows.length - 1) : same;
  const row = rows[at];
  return row && { id: row.id, at };
}
