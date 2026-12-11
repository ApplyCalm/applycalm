// What tab-host.ts writes once it has read the tab, as snapshot.e2e.ts reads it back.
import { Schema } from "effect";

const Read = Schema.Struct({
  read: Schema.Struct({ address: Schema.String, title: Schema.String, tree: Schema.String }),
});
const Called = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
  content: Schema.Array(Schema.Struct({ type: Schema.String, text: Schema.String })),
});
const Tools = Schema.Struct({
  listed: Schema.Struct({
    tools: Schema.Array(Schema.Struct({ name: Schema.String, annotations: Schema.Unknown })),
  }),
  onEmployer: Called,
  onLinkedIn: Called,
  toJob: Called,
  toUnknown: Called,
  toWritten: Schema.Struct({
    result: Schema.optionalKey(Called),
    error: Schema.optionalKey(Schema.Struct({ message: Schema.String })),
  }),
  typed: Called,
  clicked: Called,
  unknown: Called,
  hovered: Schema.Struct({
    result: Schema.optionalKey(Called),
    error: Schema.optionalKey(Schema.Struct({ message: Schema.String })),
  }),
});
export const readResult = Schema.decodeUnknownSync(
  Schema.Struct({
    blank: Schema.Unknown,
    employer: Read,
    widget: Read,
    tools: Tools,
    still: Schema.Struct({ read: Read, loading: Schema.Boolean }),
    navigated: Schema.Record(Schema.String, Schema.Unknown),
    acted: Schema.Struct({
      board: Schema.Record(Schema.String, Schema.Unknown),
      consent: Schema.Record(Schema.String, Schema.Unknown),
    }),
    owned: Schema.Struct({
      consent: Schema.Struct({
        check: Schema.Unknown,
        afterAgent: Schema.Number,
        mayBefore: Schema.Unknown,
        afterClick: Schema.Number,
        late: Schema.Unknown,
        mayAfter: Schema.Unknown,
        afterSecondClick: Schema.Number,
        persons: Schema.Struct({ before: Schema.Boolean, afterClick: Schema.Boolean }),
      }),
      employer: Schema.Record(Schema.String, Schema.Union([Schema.Number, Schema.Boolean])),
      posts: Schema.Record(Schema.String, Schema.String),
      taken: Schema.Struct({ moved: Schema.Unknown, stayedOn: Schema.String }),
    }),
    offWeb: Schema.Record(Schema.String, Schema.Unknown),
    limited: Schema.Record(Schema.String, Schema.Unknown),
    lateForms: Schema.Struct({
      late: Schema.Unknown,
      never: Schema.Unknown,
      madeDuringLoad: Schema.Unknown,
      attachedAfterClose: Schema.Boolean,
      blankFrames: Schema.Struct({ madeBefore: Schema.Unknown, madeDuring: Schema.Unknown }),
    }),
    downloads: Schema.Array(Schema.Unknown),
    crashed: Schema.Struct({ ended: Schema.Unknown, thrown: Schema.Array(Schema.String) }),
    crashedLoading: Schema.Struct({ thrown: Schema.Array(Schema.String) }),
  }),
);
