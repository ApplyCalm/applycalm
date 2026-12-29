// The rules of the message box's "@" menu, which names a provider's model for a helper to work on, as
// T3 Code's composer names one (composerTrigger.ts and composerModelMentions.ts).
import type { HelperAsk } from "../../shared/helper-calls.ts";
import type { ItemGroup, Source } from "./picker-models.ts";
import { type Slash, slashInside } from "./slash-commands.ts";
import { cliOfSource, onSetup, setupOf } from "./sources.ts";

/** A model the person can ask. */
export interface AskedModel {
  readonly key: string;
  readonly source: Source;
  readonly label: string;
  /** What the search looks in, besides the label. */
  readonly alias?: string | undefined;
  readonly agent: HelperAsk["agent"];
}

/** The model the person is naming, up to the caret. An `@` inside a word, as an address has, names none. */
export function mentionAt(text: string, caret: number): Slash | undefined {
  const query = /(?<!\S)@([^\s@]*)$/u.exec(text.slice(0, caret))?.[1];
  return query === undefined ? undefined : { query, start: caret - query.length - 1, end: caret };
}

const TYPED: ReadonlySet<string> = new Set(["insertText", "insertCompositionText"]);

/**
 * Where the person just typed an `@` that names a model, or a `/` after other words. One that was
 * pasted or put back opens nothing.
 */
export function typedSign(text: string, caret: number, inputType: string): number | undefined {
  const at = mentionAt(text, caret) ?? slashInside(text, caret);
  return at?.query === "" && TYPED.has(inputType) ? at.start : undefined;
}

/** `text` once a model was picked for `at`, and where the caret goes. The words around it stay. */
export function withoutMention(text: string, { start, end }: Pick<Slash, "start" | "end">) {
  const [before, after] = [text.slice(0, start), text.slice(end)];
  // The spaces that stood on both sides of the name would be two together.
  const joined = /(?:^|\s)$/u.test(before) ? after.replace(/^ /u, "") : after;
  return { text: `${before}${joined}`, caret: start };
}

/** The part of an agent that a pick of a model of `source` names. */
function agentOf({ id, kind }: Source, model: string): HelperAsk["agent"] {
  const setup = onSetup(id);
  if (kind === "pi") return { pi: true, ...setup, model };
  if (kind === "openCode") return { openCode: true, ...setup, model };
  const cli = cliOfSource(id);
  if (cli) return { cli, ...setup, model };
  return { account: setupOf(id), model: model || null, effort: null, serviceTier: null };
}

/** The models of the agent menu that can be asked now: the `starred` ones, then the menu's order. */
export function askable(
  groups: readonly ItemGroup[],
  starred: readonly ItemGroup[] = [],
): AskedModel[] {
  const items = new Map(
    [...starred, ...groups].flatMap((group) =>
      group.items.map((item) => [item.key, item] as const),
    ),
  );
  return [...items.values()].flatMap(({ key, source, label, alias, value, kind, unavailable }) =>
    kind === "account" || unavailable
      ? []
      : [{ key, source, label, alias, agent: agentOf(source, value) }],
  );
}

const plain = (text: string): string => text.normalize("NFKC").toLowerCase();
const squashed = (text: string): string => plain(text).replaceAll(/[^\p{L}\p{M}\p{N}]/gu, "");

/**
 * Those of `options` that `query` finds: the ones with a word that begins with each of its words, or
 * else, as "gpt55" for GPT-5.5, those that hold it once both lose their marks and spaces.
 */
function search<O>(options: readonly O[], nameOf: (option: O) => string, query: string) {
  const words = plain(query)
    .split(/[^\p{L}\p{M}\p{N}.]+/u)
    .filter(Boolean);
  const begins = options.filter((option) => {
    const names = plain(nameOf(option)).split(/[^\p{L}\p{M}\p{N}.]+/u);
    return words.every((word) => names.some((name) => name.startsWith(word)));
  });
  const whole = squashed(query);
  return begins.length > 0
    ? { begins: true, options: begins }
    : {
        begins: false,
        options: options.filter((option) => squashed(nameOf(option)).includes(whole)),
      };
}

/**
 * What `query` finds in each of `groups`, searched by itself so that a find in one hides none of
 * another. The groups where it begins a word stand first.
 */
export function named<O>(
  groups: readonly (readonly O[])[],
  nameOf: (option: O) => string,
  query: string,
): readonly O[] {
  const found = groups.map((options) => search(options, nameOf, query));
  return [true, false].flatMap((first) =>
    found.filter(({ begins }) => begins === first).flatMap(({ options }) => options),
  );
}

/** What a search looks in to find a model. */
export const modelName = ({ label, alias = "", source, agent }: AskedModel): string =>
  [label, alias, source.name, agent.model ?? ""].join(" ");
