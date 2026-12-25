// What a test asks of tab-acts.ts and what it wrote, as files carry them to and from its Electron.
import { Schema } from "effect";

const Named = { role: Schema.String, name: Schema.String };
const Field = { ...Named, means: Schema.optionalKey(Schema.String) };

const Steps = Schema.Array(
  Schema.Union([
    Schema.Struct({ ...Field, kind: Schema.Literal("select"), option: Schema.String }),
    Schema.Struct({ ...Field, kind: Schema.Literal("check"), checked: Schema.Boolean }),
    Schema.Struct({ ...Field, kind: Schema.Literal("press"), key: Schema.String }),
    Schema.Struct({ ...Field, kind: Schema.Literal("type"), text: Schema.String }),
    Schema.Struct({ ...Named, kind: Schema.Literal("upload"), path: Schema.String }),
    Schema.Struct({ ...Named, kind: Schema.Literal("click") }),
  ]),
);

export type Steps = typeof Steps.Type;
export const stepsIn = Schema.decodeUnknownSync(Schema.fromJsonString(Steps));

/** What tab-acts.ts wrote: what each act answered, the answers the page then holds, and its read. */
export const readActs = Schema.decodeUnknownSync(
  Schema.Struct({
    answers: Schema.Array(Schema.Unknown),
    kept: Schema.Unknown,
    tree: Schema.String,
  }),
);
