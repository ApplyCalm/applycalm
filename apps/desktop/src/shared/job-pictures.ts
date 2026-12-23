// The files the person attaches to a message or to an answer on a question card: what the page
// sends, and what it is given back. The main process checks each input with these schemas (rule
// 26), and reads each file's kind from its bytes, never from what the page says of it.
import { PointedFields } from "@applycalm/core/message-fields";
import {
  DOCUMENT_TEXT_MAX,
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "@applycalm/core/picture-kind";
import { Schema } from "effect";
import { ApplicationIdSchema, MESSAGE_MAX, WrittenAnswerSchema } from "./job.ts";

const SentPictureSchema = Schema.Struct({
  name: Schema.String.check(Schema.isMaxLength(PICTURE_NAME_MAX)),
  bytes: Schema.Uint8Array.check(
    Schema.makeFilter((bytes) => bytes.byteLength <= PICTURE_BYTES_MAX),
  ),
});

/** A text the page holds and no file does, such as a paste too long for the message. */
const SentTextSchema = Schema.Struct({
  name: SentPictureSchema.fields.name,
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(DOCUMENT_TEXT_MAX)),
  size: Schema.Int.check(
    Schema.isGreaterThanOrEqualTo(0),
    Schema.isLessThanOrEqualTo(PICTURE_BYTES_MAX),
  ),
});
type SentFile = typeof SentPictureSchema.Type | typeof SentTextSchema.Type;

const together = (files: readonly SentFile[]) =>
  files.reduce((sum, file) => sum + ("text" in file ? file.size : file.bytes.byteLength), 0);

/** The files sent at once. No more reaches the main process than an application may hold. */
const SentFilesSchema = Schema.Array(Schema.Union([SentPictureSchema, SentTextSchema])).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(PICTURES_MAX),
  Schema.makeFilter((pictures) => together(pictures) <= PICTURES_BYTES_MAX),
);
export type SentFiles = typeof SentFilesSchema.Type;

/** A message with its files. */
export const PicturedMessageSchema = Schema.Struct({
  application: ApplicationIdSchema,
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(MESSAGE_MAX)),
  pictures: SentFilesSchema,
  fields: Schema.optionalKey(PointedFields),
});
export type PicturedMessage = typeof PicturedMessageSchema.Type;

/** The person's words on a question card with the files that go with them. */
export const PicturedAnswerSchema = Schema.Struct({
  ...WrittenAnswerSchema.fields,
  pictures: SentFilesSchema,
});
export type PicturedAnswer = typeof PicturedAnswerSchema.Type;

/**
 * Why pictures were not kept: one is no picture by its bytes, too large or named too long, the
 * application would hold too many or too much, or its site is not confirmed yet.
 */
export const PictureRefusalSchema = Schema.Struct({
  reason: Schema.Literals([
    "kind",
    "size",
    "name",
    "count",
    "total",
    "early",
    "noText",
    "unreadable",
    "expanded",
    "longText",
    "textTotal",
  ]),
  /** The name of the file that is the reason, when one is. */
  picture: Schema.optionalKey(Schema.String),
});
export type PictureRefusal = typeof PictureRefusalSchema.Type;

/** Whether a message or an answer was kept with its files. One that was not is kept in no part. */
export const PicturesAnswerSchema = Schema.Union([
  Schema.Struct({ kept: Schema.Literal(true) }),
  Schema.Struct({ kept: Schema.Literal(false), ...PictureRefusalSchema.fields }),
]);
export type PicturesAnswer = typeof PicturesAnswerSchema.Type;

/** One picture of an application's feed, by the number the feed names it by. */
export const PictureAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  picture: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});
export type PictureAsk = typeof PictureAskSchema.Type;

/**
 * The picture of the form a fill run handed over as ready to submit, by the run and how many
 * handoffs came before it there, as the ready card names it.
 */
export const FormPictureAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  run: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  handoff: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});
export type FormPictureAsk = typeof FormPictureAskSchema.Type;

/** A picture as an address the page draws, of one of the four kinds, or null when it is gone. */
const PictureAddressSchema = Schema.NullOr(
  Schema.String.check(
    Schema.isPattern(/^data:image\/(?:gif|jpeg|png|webp);base64,[A-Za-z0-9+/]*={0,2}$/),
  ),
);

const extracted = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(DOCUMENT_TEXT_MAX));
export const DocumentAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  document: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  copy: Schema.optionalKey(extracted),
});
export type DocumentAsk = typeof DocumentAskSchema.Type;
export const parseDocumentText = Schema.decodeUnknownSync(Schema.NullOr(extracted));

export const parsePicturesAnswer = Schema.decodeUnknownSync(PicturesAnswerSchema);
export const parsePictureAddress = Schema.decodeUnknownSync(PictureAddressSchema);
