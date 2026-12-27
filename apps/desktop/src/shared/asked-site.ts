// What the page and a phone send to open the page a site card asks about.
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

/** The site card whose page the person opens to look at it first. It names no address of its own. */
export const AskedSiteSchema = Schema.Struct({
  application: ApplicationIdSchema,
  domain: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(253)),
  asked: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(40)),
});
export type AskedSite = typeof AskedSiteSchema.Type;
