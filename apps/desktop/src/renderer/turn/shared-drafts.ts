// What the person ticked and wrote on a question several forms ask, kept in the page until it is
// sent, as an answer on an application's own card is (answer-draft.ts). Words stay where they were
// written, on the shared card or on a form's own, and shownFor alone says which of the two counts for
// a form. What gives way to others on the shared card stays in its list, so nothing typed is lost.
import { useSyncExternalStore } from "react";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { ANSWER_MAX } from "../../shared/job.ts";
import { answers } from "../workspace/answer-draft.ts";
import { boxes } from "../workspace/box-draft.ts";
import { keptStore, useKept } from "../workspace/kept.ts";
import {
  askKey,
  comparedIn,
  draftsFor,
  type FormWords,
  goesAlong,
  type PersonSet,
} from "./question-steps.ts";
import type { SharedAnswer } from "./use-shared-answers.ts";

/** One answer for several forms that the person began. */
export interface SharedDraft {
  /** The words in the field, or undefined while they only chose whether to save them. */
  readonly text?: string | undefined;
  /** They typed the words, which stand nowhere else. */
  readonly typed: boolean;
  readonly save: boolean;
  /** The forms it is for that wait still, by question: all that asked as they began, or got a tick. */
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

/** Whether they changed its words there, or chose to save them, which no other card may undo. */
const hasOwn = (ask: AskedQuestion): boolean =>
  ownWords(ask) !== undefined || answers.get(askKey(ask))?.save === true;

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

/** The words there are for a form on its own card: the person's, or the agent's. */
export function wordsOf(ask: AskedQuestion): FormWords {
  const own = ownWords(ask);
  return { text: own ?? ask.draft, own: own !== undefined };
}

const onOwn = (ask: AskedQuestion): SharedAnswer => ({
  text: answers.get(askKey(ask))?.text ?? ask.draft,
  save: answers.get(askKey(ask))?.save ?? false,
});

/** The words and Save on the shared card, where the forms ticked there have the draft `agreed`. */
export const onShared = (same: string, agreed: string): SharedAnswer => ({
  text: draftOf(same)?.text ?? agreed,
  save: draftOf(same)?.save ?? false,
});

/** Whether the form of `ask` goes along with a shared answer that was begun. */
export function goesShared(ask: AskedQuestion): boolean {
  const { ticks, drafts } = shared.get(ALL);
  return drafts.has(ask.same ?? "") && goesAlong(ask, setOf(ticks, drafts));
}

/** What is on show for the form of `ask` now: the shared answer it goes along with, or its own card. */
export const shownFor = (ask: AskedQuestion): SharedAnswer =>
  goesShared(ask) ? onShared(ask.same ?? "", ask.draft) : onOwn(ask);

export const sharedDrafts = {
  tick: (ask: AskedQuestion, on: boolean) => {
    change((now) => ticked(now, [askKey(ask)], on));
    const draft = draftOf(ask.same ?? "");
    if (on && ask.same !== undefined && draft !== undefined)
      draftBy(ask.same, draft.seen, ({ seen }) => ({ seen: new Set([...seen, askKey(ask)]) }));
  },
  /** Keeps what the person types in `field`. */
  write: (same: string, seen: ReadonlySet<string>, text: string, field: string) =>
    draftBy(same, seen, () => ({ text, typed: true, field })),
  /** Puts `text` in the field, from the agent's draft for `from` if it is one. */
  put: (same: string, seen: ReadonlySet<string>, text: string, from?: string) =>
    draftBy(same, seen, (draft) => ({ ...inPlace(draft, text), from })),
  save: (same: string, seen: ReadonlySet<string>, save: boolean) =>
    draftBy(same, seen, () => ({ save })),
  /** Lets the answer for `same` go after it went out, unless a form or the person's list needs it. */
  ends: (same: string) => {
    const { ticks, drafts } = shared.get(ALL);
    const { seen = new Set<string>(), mine = [] } = drafts.get(same) ?? {};
    const goes = (key: string) => ticks.get(key) ?? answers.get(key) === undefined;
    if (seen.size > 0 && (mine.length > 0 || [...seen].some(goes))) return;
    change((now) => ({ ...now, drafts: without(now.drafts, [same]) }));
  },
  /** Takes the questions with `keys`, which wait no more, out of every shared answer. */
  over: (keys: readonly string[]) => {
    const gone = new Set(keys);
    change(({ ticks, drafts }) => ({
      ticks: without(ticks, keys),
      drafts: new Map(
        [...drafts].map(([same, draft]) => [same, { ...draft, seen: draft.seen.difference(gone) }]),
      ),
    }));
  },
  /** Forgets what the person set and wrote for `asks`, which have their answer. */
  answered: (asks: readonly AskedQuestion[]) => {
    const keys = asks.map(askKey);
    sharedDrafts.over(keys);
    for (const key of keys) answers.change(key, () => undefined);
  },
  /** Asks all of `asks` once again, from what stands on the own card of `from`. */
  together: (from: AskedQuestion, asks: readonly AskedQuestion[]) => {
    const keys = asks.map(askKey);
    const { agreed } = draftsFor({ asks, to: asks.filter(goesShared) }, wordsOf);
    const before = onShared(from.same ?? "", agreed);
    change((now) => ticked(now, keys, true));
    if (from.same === undefined) return;
    const { text } = onOwn(from);
    const by = ownWords(from) === undefined ? askKey(from) : undefined;
    const { save } = answers.get(askKey(from)) ?? {};
    const compared = comparedIn(asks);
    const [brings, stood] = [compared(text), compared(before.text)];
    draftBy(from.same, new Set(keys), (draft) => ({
      // An empty card takes no words away, and its Save is not of the words that stood there.
      ...(brings === "" ? {} : { ...inPlace(draft, text), from: by }),
      ...(brings === "" && stood !== "" ? {} : { save: save ?? (before.save && brings === stood) }),
      seen: new Set([...draft.seen, ...keys]),
    }));
  },
  /**
   * Lets go of what no question asks any more, where `along` are those that go with a shared card. A
   * shared answer ends with the last form it was for, and a tick with its card. `held` stays, as the
   * person has it before them.
   */
  settle: (isOver: (key: string) => boolean, along: ReadonlySet<string>, held: string) => {
    const { ticks, drafts } = shared.get(ALL);
    const over = [...drafts.values()].flatMap(({ seen }) => [...seen].filter(isOver));
    const loose = [...ticks].flatMap(([key, on]) => (on && !along.has(key) ? [key] : []));
    if (over.length > 0) sharedDrafts.over(over);
    if (loose.length > 0) change((now) => ({ ...now, ticks: without(now.ticks, loose) }));
    for (const [same, { seen }] of shared.get(ALL).drafts)
      if (seen.size === 0 && same !== held) sharedDrafts.ends(same);
  },
};

/** Why the answer on show for the form of `ask` can't go again: files beside it, no words or too many. */
export type NotAgain = "empty" | "files" | "long" | undefined;
export function notAgain(ask: AskedQuestion): NotAgain {
  if (hasFiles(ask)) return "files";
  const { length } = shownFor(ask).text.trim();
  return length === 0 ? "empty" : length > ANSWER_MAX ? "long" : undefined;
}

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
export function usePersonSet(): PersonSet {
  const [{ ticks, drafts }] = useKept(shared, ALL);
  return setOf(ticks, drafts);
}

/** What the steps of the page ask of `drafts`. */
function setOf(ticks: Shared["ticks"], drafts: Shared["drafts"]): PersonSet {
  return {
    ticks,
    begunFor: new Map([...drafts].map(([same, { seen }]) => [same, seen])),
    begun: hasOwn,
  };
}
