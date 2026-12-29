// The reports kept until the app closes: the person's own, and each the agent asked for.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_REPORT } from "../../../src/renderer/report/draft.ts";
import { keptDrafts } from "../../../src/renderer/report/report-context.ts";

const draft = (title: string) => ({ ...NO_REPORT, title });

void test("a report the agent asked for never takes the place of the person's own, or of another", () => {
  const { own, of } = keptDrafts();
  own.set(draft("Mine"));
  const one = of("one", draft("One"));
  const two = of("two", draft("Two"));
  one.set(draft("One, with my words"));
  assert.deepEqual(
    [own, one, two].map((kept) => kept.get().title),
    ["Mine", "One, with my words", "Two"],
  );
});

void test("the agent's report opens as the person left it, and as new once they cleared it", () => {
  const { of } = keptDrafts();
  of("one", draft("One")).set(draft("Changed"));
  assert.equal(of("one", draft("One")).get().title, "Changed");
  of("one", draft("One")).set(NO_REPORT);
  assert.equal(of("one", draft("One")).get().title, "One");
});

void test("a report nobody changed opens in the language of now", () => {
  const { of } = keptDrafts();
  of("one", draft("One"));
  assert.equal(of("one", draft("واحد")).get().title, "واحد");
});
