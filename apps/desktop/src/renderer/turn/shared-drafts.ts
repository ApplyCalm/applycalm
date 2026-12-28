// What the person ticked and wrote on a question several forms ask, kept in the page until it is
// sent, as an answer on an application's own card is (answer-draft.ts). Words stand at one place: on
// the shared card for the forms that go along, or on a form's own card. What gives way to others on
// the shared card stays in its list, so nothing the person typed is lost.
import { useSyncExternalStore } from "react";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { answers } from "../workspace/answer-draft.ts";
import { boxes } from "../workspace/box-draft.ts";
import { keptStore, useKept } from "../workspace/kept.ts";
import { askKey, goesAlong, type PersonSet } from "./question-steps.ts";

/** One answer for several forms that the person began. */
export interface SharedDraft {
  /** The words in the field, or undefined while they only chose whether to save them. */
  readonly text?: string | undefined;
  /** They typed the words, which stand nowhere else. */
  readonly typed: boolean;
  readonly save: boolean;
  /** The forms that asked as they began, by question. */
  readonly seen: ReadonlySet<string>;
  /** The agent's draft they started from, by one of its questions. */
  readonly from?: string | undefined;
  /** What they typed before something else took its place in the field. */
  readonly mine: readonly string[];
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

const hasOwn = (ask: AskedQuestion): boolean => ownWords(ask) !== undefined;

/** Whether files go with the answer on its own card, which takes no other form's answer. */
export const hasFiles = ({ application, number }: AskedQuestion): boolean =>
  boxes.get(`${application}/question/${String(number)}`).pictures.length > 0;

/** Those of `asks` whose own card has files, by askKey, drawn again as a file comes or goes. */
export function useWithFiles(asks: readonly AskedQuestion[]): ReadonlySet<string> {
  const keys = useSyncExternalStore(boxes.subscribe, () =>
    asks.filter(hasFiles).map(askKey).join(" "),
  );
  return new Set(keys.split(" "));
}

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

/** Changes the answer begun for `same` by `next`, or begins one that `seen` asked for by then. */
const draftBy = (
  same: string,
  seen: ReadonlySet<string>,
  next: (draft: SharedDraft) => Partial<SharedDraft>,
) =>
  change((now) => {
    const draft = now.drafts.get(same) ?? { typed: false, save: false, seen, mine: [] };
    return { ...now, drafts: new Map([...now.drafts, [same, { ...draft, ...next(draft) }]]) };
  });

/** What takes the place of the words in the field, which are kept where the person typed them. */
const inPlace = (
  { text = "", typed, mine }: Pick<SharedDraft, "text" | "typed" | "mine">,
  next: string,
) => ({
  text: next,
  typed: false,
  mine: !typed || text.trim() === "" || mine.includes(text) ? mine : [...mine, text],
  // A field takes other words from outside only as a new one, also the same words once more.
  field: `put ${crypto.randomUUID()}`,
});

/** The answer begun for the forms that share `same`. */
export const draftOf = (same: string): SharedDraft | undefined => shared.get(ALL).drafts.get(same);

export const sharedDrafts = {
  tick: (ask: AskedQuestion, on: boolean) => change((now) => ticked(now, [askKey(ask)], on)),
  /** Keeps what the person types in `field`. */
  write: (same: string, seen: ReadonlySet<string>, text: string, field: string) =>
    draftBy(same, seen, () => ({ text, typed: true, field })),
  /** Puts `text` in the field, from the agent's draft for `from` if it is one. */
  put: (same: string, seen: ReadonlySet<string>, text: string, from?: string) =>
    draftBy(same, seen, (draft) => ({ ...inPlace(draft, text), from })),
  save: (same: string, seen: ReadonlySet<string>, save: boolean) =>
    draftBy(same, seen, () => ({ save })),
  drop: (same: string) => change((now) => ({ ...now, drafts: without(now.drafts, [same]) })),
  /** Forgets what was set for `asks`, which have their answer. */
  answered: (asks: readonly AskedQuestion[]) => {
    const keys = asks.map(askKey);
    change((now) => ({ ...now, ticks: without(now.ticks, keys) }));
    for (const key of keys) answers.change(key, () => undefined);
  },
  /** Gives the question of `ask` its own card with `text`, as no other form goes with it now. */
  alone: (ask: AskedQuestion, { text, save }: Pick<SharedDraft, "text" | "save">) => {
    const key = askKey(ask);
    // Its tick was for the shared card, and would take the question from under the person later.
    change((now) => ({ ...now, ticks: without(now.ticks, [key]) }));
    if (text !== undefined) answers.change(key, () => ({ text, save }));
  },
  /** Asks all of `asks` once again, from what the person wrote on the card of `from`. */
  together: (from: AskedQuestion, asks: readonly AskedQuestion[]) => {
    const seen = new Set(asks.map(askKey));
    change((now) => ticked(now, [...seen], true));
    const [{ same }, text] = [from, ownWords(from)];
    if (same === undefined || (text === undefined && draftOf(same) === undefined)) return;
    const save = answers.get(askKey(from))?.save;
    draftBy(same, seen, (draft) => ({
      ...(text === undefined ? {} : { ...inPlace(draft, text), from: undefined }),
      save: save ?? draft.save,
      seen,
    }));
  },
};

/** The answer that is on show for the form of `ask` now: the shared one, or that of its own card. */
export function onShow(ask: AskedQuestion): { readonly text: string; readonly save: boolean } {
  const { ticks, drafts } = shared.get(ALL);
  const draft = drafts.get(ask.same ?? "");
  if (draft?.text !== undefined && goesAlong(ask, setOf(ticks, drafts)))
    return { text: draft.text, save: draft.save };
  const own = answers.get(askKey(ask));
  return { text: own?.text ?? ask.draft, save: own?.save ?? false };
}

/** Why the answer on show for the form of `ask` can't go again: no words, or files beside them. */
export type NotAgain = "empty" | "files" | undefined;
export const notAgain = (ask: AskedQuestion): NotAgain =>
  hasFiles(ask) ? "files" : onShow(ask).text.trim() === "" ? "empty" : undefined;

const hears = (heard: () => void) => {
  const stops = [shared, answers, boxes].map((store) => store.subscribe(heard));
  return () => {
    for (const stop of stops) stop();
  };
};
/** The same, drawn again as the answer changes. */
export const useNotAgain = (ask: AskedQuestion): NotAgain =>
  useSyncExternalStore(hears, () => notAgain(ask));

/** What the person set so far, drawn again as they change it. */
export function useSharedDrafts(): {
  readonly set: PersonSet;
  readonly drafts: ReadonlyMap<string, SharedDraft>;
} {
  const [{ ticks, drafts }] = useKept(shared, ALL);
  return { set: setOf(ticks, drafts), drafts };
}

/** What the steps of the page ask of `drafts`. */
export function setOf(ticks: Shared["ticks"], drafts: Shared["drafts"]): PersonSet {
  return {
    ticks,
    begunFor: new Map([...drafts].map(([same, { seen }]) => [same, seen])),
    begun: hasOwn,
    holds: (ask) => {
      const draft = drafts.get(ask.same ?? "");
      if (draft === undefined) return false;
      return draft.mine.length > 0 || (draft.typed && hasOwn(ask));
    },
  };
}
