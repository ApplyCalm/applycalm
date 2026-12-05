// Shared schemas for Settings status, confirmed employer sites, diagnostics, and workspace export.
import { Schema } from "effect";

export const CodexStatusSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("ready"), version: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("wrongVersion"),
    found: Schema.String,
    expected: Schema.String,
  }),
  Schema.Struct({ kind: Schema.Literal("missing"), expected: Schema.String }),
]);
export type CodexStatus = typeof CodexStatusSchema.Type;
export const parseCodexStatus = Schema.decodeUnknownSync(CodexStatusSchema);

export const ConfirmedSiteSchema = Schema.Struct({
  id: Schema.String,
  applicationId: Schema.String,
  domain: Schema.String,
  company: Schema.NullOr(Schema.String),
  roleTitle: Schema.NullOr(Schema.String),
  confirmedAt: Schema.String,
});
export type ConfirmedSite = typeof ConfirmedSiteSchema.Type;
export const parseConfirmedSites = Schema.decodeUnknownSync(Schema.Array(ConfirmedSiteSchema));

export const SiteIdSchema = Schema.String.check(Schema.isPattern(/^[1-9]\d{0,8}$/));

export const ExportResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("exported"), folder: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("cancelled") }),
]);
export type ExportResult = typeof ExportResultSchema.Type;
export const parseExportResult = Schema.decodeUnknownSync(ExportResultSchema);

export const parseDiagnosticsText = Schema.decodeUnknownSync(Schema.String);
