// What the page asks of the worker that reads a PDF which may be locked, and what it hears back.
// PDF.js posts messages of its own there, so each side takes only these.
import { Schema } from "effect";

const PdfAsk = Schema.Union([
  Schema.Struct({ bytes: Schema.Uint8Array, password: Schema.String, most: Schema.Int }),
  Schema.Struct({ bytes: Schema.Uint8Array }),
]);
export type PdfAsk = typeof PdfAsk.Type;
export const isPdfAsk = Schema.is(PdfAsk);

const PdfAnswer = Schema.Union([
  Schema.Struct({ locked: Schema.Boolean }),
  Schema.Struct({ text: Schema.String }),
  Schema.Struct({ reason: Schema.Literals(["password", "unreadable", "noText", "longText"]) }),
]);
export type PdfAnswer = typeof PdfAnswer.Type;
export const isPdfAnswer = Schema.is(PdfAnswer);
