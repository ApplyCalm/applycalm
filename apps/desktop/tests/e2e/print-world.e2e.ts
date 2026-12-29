// CVs in scripts the app's own faces do not hold, printed in real Electron and read back as an
// application system reads them. The letters come from the computer's own fonts, so a computer with
// none for a script fails here rather than printing boxes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cvDocx } from "@applycalm/resume-engine/docx";
import { textOf } from "@applycalm/resume-engine/extract";
import { linesOf } from "../../../../packages/resume-engine/tests/long-cvs.ts";
import { needsWordCopy } from "@applycalm/core/approved-files";
import { LIMIT } from "./app.ts";
import { isPrintCvName } from "./print-cvs.ts";
import { WORLD_CVS } from "./print-cvs-world.ts";
import { printed } from "./print-run.ts";

// A wide bracket and a half-width kana read back in their plain form, which is the same letter.
const plain = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim();

for (const [name, cv] of Object.entries(WORLD_CVS))
  void test(
    `a CV in ${cv.language} (${name}) reads back whole from its PDF, or from its Word copy where it has one`,
    LIMIT,
    async () => {
      assert.ok(isPrintCvName(name));
      const written = plain(linesOf(cv).join(" "));
      const pdf = plain(await textOf({ kind: "pdf", bytes: await printed(name) }));
      if (!needsWordCopy(cv.language)) return assert.equal(pdf, written);
      // A PDF that read back whole would need no Word copy beside it.
      assert.notEqual(pdf, written);
      assert.equal(plain(await textOf({ kind: "docx", bytes: cvDocx(cv) })), written);
    },
  );
