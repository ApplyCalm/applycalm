// The answers the person saved for later applications, with the columns of ARCHITECTURE §6.2 and
// the language of §12.5. Each question is kept once, by its words as they were first asked.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE qa_memory (
      id INTEGER PRIMARY KEY,
      question_canonical TEXT NOT NULL,
      question_variants_json TEXT NOT NULL,
      answer_text TEXT NOT NULL,
      category TEXT NOT NULL
        CHECK (category IN ('logistics', 'motivation', 'compensation', 'eeo', 'custom')),
      auto_fill INTEGER NOT NULL CHECK (auto_fill IN (0, 1)),
      language TEXT NOT NULL CHECK (language IN ('en', 'ar')),
      updated_at TEXT NOT NULL
    )
  `;
});
