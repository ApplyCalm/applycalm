// Writes the parts of a CV's draft to the workspace, one after another (ARCHITECTURE §7, step 1).
import { type DraftPart, draftOf, keepDraft } from "@applycalm/core/cv-drafts";
import { Option, Schema } from "effect";
import type { Workspace } from "./workspace.ts";

interface DraftOptions<T> {
  readonly workspace: Workspace;
  readonly part: DraftPart;
  readonly schema: Schema.Codec<T, unknown>;
  readonly failed: (error: unknown) => void;
}

export interface Drafts<T> {
  /** Keeps `draft` in the place of the one before, or nothing any more. */
  readonly keep: (draft: T | undefined) => void;
  /** The draft of before a restart. One this version can't read is dropped, and `failed` hears. */
  readonly load: () => Promise<T | undefined>;
  /** Whether the newest draft is on the disk. One on its way there can still fail. */
  readonly safe: () => boolean;
  /** The write under way, if any, which ends once the last draft is on the disk or failed. */
  readonly settled: () => Promise<void> | undefined;
}

export function draftsOf<T>({ workspace, part, schema, failed }: DraftOptions<T>): Drafts<T> {
  const asText = Schema.fromJsonString(schema);
  const [write, read] = [Schema.encodeSync(asText), Schema.decodeUnknownOption(asText)];
  let next: { readonly draft: T | undefined } | undefined;
  let writing: Promise<void> | undefined;
  let written = true;
  /** Writes the newest draft until there is none newer, so typing fast writes no line twice. */
  const writes = async () => {
    // A draft that cannot be written fails at once, and `writing` has to hold this by then.
    await Promise.resolve();
    while (next !== undefined) {
      const { draft } = next;
      next = undefined;
      try {
        await workspace(keepDraft(part, draft === undefined ? undefined : write(draft)));
        written = true;
      } catch (error) {
        // The next change writes again, and a quit warns until one is good.
        written = false;
        failed(error);
      }
    }
    writing = undefined;
  };
  return {
    keep: (draft) => {
      next = { draft };
      writing ??= writes();
    },
    load: async () => {
      const body = await workspace(draftOf(part));
      if (body === undefined) return undefined;
      const draft = Option.getOrUndefined(read(body));
      if (draft !== undefined) return draft;
      failed(new Error(`This version of ApplyCalm can't read the ${part} part of a CV's draft`));
      await workspace(keepDraft(part, undefined));
      return undefined;
    },
    safe: () => written && writing === undefined,
    settled: () => writing,
  };
}
