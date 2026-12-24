// What a phone sends to see a page of the PDF that Approve CV would send.
import { CvPageAsked } from "@applycalm/core/phone-link/job";
import { Schema } from "effect";
import { CvApprovalSchema } from "./job.ts";

export const CvPageSchema = Schema.Struct({
  ...CvApprovalSchema.fields,
  page: CvPageAsked.fields.page,
});
