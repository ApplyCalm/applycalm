// What a web search looks for (ARCHITECTURE §6.6): the words a press gives it, and the name a search
// has from them.
import { addLook, forgetAsked, lookOf } from "@applycalm/core/job-looks";
import { beginSearch, changeWishes } from "@applycalm/core/look-pages";
import { renameSearch } from "@applycalm/core/searches";
import { Effect } from "effect";
import type { SearchWeb } from "../shared/find-jobs.ts";
import { nameWithSite, searchNameOf, searchNumber } from "../shared/searches.ts";

/** Puts `words` in place of what `search` looks for. A name the person gave it stays. */
const changesWords = (search: number, words: readonly string[]) =>
  Effect.gen(function* () {
    const { name, wishes, pageUrl } = yield* lookOf(search);
    yield* changeWishes(search, words);
    const site = pageUrl === null ? undefined : new URL(pageUrl).host;
    const names = [wishes, wishes.filter(({ on }) => on)].flatMap((all) => {
      const own = searchNameOf(all.map(({ text }) => text));
      // Its first page's site joined a name another search had too.
      return site === undefined ? [own] : [own, nameWithSite(own, site)];
    });
    // A name that is the site alone tells nothing of the words, and the person may have chosen it.
    const isSite = site !== undefined && name === nameWithSite("", site);
    const ours = names.includes(name) && !isSite;
    if (ours) yield* renameSearch(search, searchNameOf(words));
  });

/** Whether the person looks for anything in `search`. */
export const looksFor = (search: number) =>
  Effect.map(lookOf(search), ({ wishes }) => wishes.some(({ on }) => on));

/**
 * Begins the search of `ask` with its words, and gives what it looks for, or undefined when that is
 * nothing.
 */
export const toSearch = ({ search, wishes: words }: SearchWeb) =>
  Effect.gen(function* () {
    const known = searchNumber(search);
    if (known === null && words.length === 0) return undefined;
    const id = known ?? (yield* addLook(searchNameOf(words), words));
    if (known !== null && words.length > 0) yield* changesWords(known, words);
    if (!(yield* looksFor(id))) return undefined;
    yield* forgetAsked;
    return { id, sought: yield* beginSearch(id) };
  });
