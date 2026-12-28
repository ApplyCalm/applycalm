// What the person ticked and wrote on a question several forms ask, kept in the page until it is
// sent, as an answer on an application's own card is (answer-draft.ts).
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { answers } from "../workspace/answer-draft.ts";
import { boxes } from "../workspace/box-draft.ts";
import { keptStore, useKept } from "../workspace/kept.ts";
import { askKey, type PersonSet } from "./question-steps.ts";

/** One answer for several forms that the person began. */
export interface SharedDraft {
  /** Their words, or undefined while they only chose whether to save it. */
  readonly text?: string | undefined;
  readonly save: boolean;
  /** The forms that asked as they began, by question. */
  readonly seen: ReadonlySet<string>;
  /** The draft they started from, by one of its questions. */
  readonly from?: string | undefined;
  /** What they had written before they picked a draft. */
  readonly mine?: string | undefined;
  /** Which field they write in, as one with words from elsewhere is a new one. */
  readonly field?: string | undefined;
}

interface Shared {
  readonly ticks: ReadonlyMap<string, boolean>;
  readonly drafts: ReadonlyMap<string, SharedDraft>;
}

const EMPTY: Shared = { ticks: new Map(), drafts: new Map() };
const shared = keptStore(EMPTY, ({ ticks, drafts }) => ticks.size === 0 && drafts.size === 0);
const ALL = "all";

/** The words the person wrote on the question's own card, if they changed the agent's. */
export function ownWords(ask: AskedQuestion): string | undefined {
  const text = answers.get(askKey(ask))?.text;
  return text === undefined || text.trim() === ask.draft.trim() ? undefined : text;
}

/** Whether files go with the answer on its own card, which takes no other form's answer. */
export const hasFiles = ({ application, number }: AskedQuestion): boolean =>
  boxes.get(`${application}/question/${String(number)}`).pictures.length > 0;

const ticked = (now: Shared, keys: readonly string[], on: boolean): Shared => ({
  ...now,
  ticks: new Map([...now.ticks, ...keys.map((key) => [key, on] as const)]),
});

const without = <K, V>(map: ReadonlyMap<K, V>, keys: readonly K[]): ReadonlyMap<K, V> => {
  const left = new Map(map);
  for (const key of keys) left.delete(key);
  return left;
};

const change = (by: (now: Shared) => Shared) => shared.change(ALL, by);

/** The answer begun for the forms that share `same`. */
export const draftOf = (same: string): SharedDraft | undefined => shared.get(ALL).drafts.get(same);

export const sharedDrafts = {
  tick: (ask: AskedQuestion, on: boolean) => change((now) => ticked(now, [askKey(ask)], on)),
  /** Changes the answer begun for `same`, or begins one that `seen` asked for by then. */
  draft: (same: string, seen: ReadonlySet<string>, next: Partial<SharedDraft>) =>
    change((now) => {
      const draft = { save: false, seen, ...now.drafts.get(same), ...next };
      return { ...now, drafts: new Map([...now.drafts, [same, draft]]) };
    }),
  drop: (same: string) => change((now) => ({ ...now, drafts: without(now.drafts, [same]) })),
  /** Forgets what was set for `asks`, which have their answer. */
  answered: (asks: readonly AskedQuestion[]) => {
    const keys = asks.map(askKey);
    change((now) => ({ ...now, ticks: without(now.ticks, keys) }));
    for (const key of keys) answers.change(key, () => undefined);
  },
  /** Gives the question of `ask` its own card with `text`, as no other form goes with it now. */
  alone: (ask: AskedQuestion, { text, save }: Pick<SharedDraft, "text" | "save">) => {
    if (text !== undefined && ownWords(ask) === undefined)
      answers.change(askKey(ask), () => ({ text, save }));
  },
  /** Asks all of `asks` once again, from what the person wrote on the card of `from`. */
  together: (from: AskedQuestion, asks: readonly AskedQuestion[]) => {
    const text = ownWords(from);
    const seen = new Set(asks.map(askKey));
    change((now) => {
      const next = ticked(now, [...seen], true);
      const draft = now.drafts.get(from.same ?? "");
      if (from.same === undefined || (text === undefined && draft === undefined)) return next;
      const words = text ?? draft?.text;
      const save = draft?.save ?? answers.get(askKey(from))?.save ?? false;
      const begun = { ...draft, text: words, save, seen, field: `brought ${words ?? ""}` };
      return { ...next, drafts: new Map([...now.drafts, [from.same, begun]]) };
    });
  },
};

/** What the person set so far, drawn again as they change it. */
export function useSharedDrafts(): {
  readonly set: PersonSet;
  readonly drafts: ReadonlyMap<string, SharedDraft>;
} {
  const [{ ticks, drafts }] = useKept(shared, ALL);
  const begunFor = new Map([...drafts].map(([same, { seen }]) => [same, seen]));
  return { set: { ticks, begunFor, begun: (ask) => ownWords(ask) !== undefined }, drafts };
}
