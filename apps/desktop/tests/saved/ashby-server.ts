// Answers a copied Ashby form's page as Ashby's server would, from this computer. The page saves
// each answer as it is given and draws what the server says it saved, so this keeps those answers.
import { Schema } from "effect";
import type { Asked } from "./ashby-data.ts";
import { CV_STORE, placesNamed, schoolsNamed } from "./stand-ins.ts";

const Form = Schema.Struct({ id: Schema.String });
const isForm = Schema.is(Form);
const Opened = Schema.Struct({
  data: Schema.Struct({
    jobPosting: Schema.Struct({
      applicationForm: Schema.Unknown,
      surveyForms: Schema.Array(Schema.Unknown),
    }),
  }),
});
const readOpened = Schema.decodeUnknownSync(Schema.fromJsonString(Opened));

const Change = Schema.Struct({
  formRenderIdentifier: Schema.String,
  path: Schema.String,
  value: Schema.optional(Schema.Unknown),
  fileHandle: Schema.optional(Schema.NullOr(Schema.String)),
});
const readChange = Schema.decodeUnknownSync(Change);
const readUpload = Schema.decodeUnknownSync(Schema.Struct({ filename: Schema.String }));
const readTyped = Schema.decodeUnknownSync(
  Schema.Struct({ text: Schema.optional(Schema.String), name: Schema.optional(Schema.String) }),
);
const isEntry = Schema.is(Schema.Struct({ field: Schema.Struct({ path: Schema.String }) }));

/** The value of a changed field, in the shape the page reads back. */
function valueOf({ value, fileHandle }: typeof Change.Type) {
  if (typeof fileHandle === "string")
    return { __typename: "File", id: fileHandle, filename: fileHandle };
  return value === undefined || value === null ? null : { __typename: "JSONBox", value };
}

/** The form's own JSON, `text`, with one field's value changed. */
const withChange = (text: string, change: typeof Change.Type): string =>
  JSON.stringify(
    JSON.parse(text, (_key, one: unknown) =>
      isEntry(one) && one.field.path === change.path
        ? { ...one, fieldValue: valueOf(change) }
        : one,
    ),
  );

export interface AshbyServer {
  /** Takes the copy of a form's questions as the page opens it, with none of them answered. */
  readonly opened: (copy: string) => void;
  /** The answer to what the page asks, or nothing for what no server of this computer may answer. */
  readonly answerTo: (
    asked: Asked,
  ) => { readonly body: string; readonly saves: boolean } | undefined;
}

const found = (result: unknown) => ({ body: JSON.stringify({ data: { result } }), saves: false });

export function ashbyServer(): AshbyServer {
  const forms = new Map<string, string>();
  const changed = (name: string, asked: Asked) => {
    const change = readChange(asked.variables);
    const form = forms.get(change.formRenderIdentifier);
    if (form === undefined) return undefined;
    const now = withChange(form, change);
    forms.set(change.formRenderIdentifier, now);
    return { body: `{"data":{"${name}":${now}}}`, saves: true };
  };
  return {
    opened: (copy) => {
      const { applicationForm, surveyForms } = readOpened(copy).data.jobPosting;
      for (const form of [applicationForm, ...surveyForms])
        if (isForm(form)) forms.set(form.id, JSON.stringify(form));
    },
    answerTo: (asked) => {
      switch (asked.operationName) {
        case "ApiSetFormValue":
          return changed("setFormValue", asked);
        case "ApiSetFormValueToFile":
          return changed("setFormValueToFile", asked);
        case "ApiCreateFileUploadHandle": {
          const { filename } = readUpload(asked.variables);
          const fileUploadHandle = { handle: filename, url: `${CV_STORE}/`, fields: {} };
          return { body: JSON.stringify({ data: { fileUploadHandle } }), saves: true };
        }
        case "ApiAutocompleteGeoLocation":
          return found(placesNamed(readTyped(asked.variables).text ?? ""));
        case "ApiSearchSchoolByCanonicalName":
          return found(schoolsNamed(readTyped(asked.variables).name ?? ""));
        default:
          return undefined;
      }
    },
  };
}
