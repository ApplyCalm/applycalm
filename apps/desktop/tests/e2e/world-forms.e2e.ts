// The agent's acts on forms in ten languages, each drawn as forms are in its country, on a real
// Chromium tab: names in their own order, dates in lists, dialling codes, digits the page rewrites,
// a kana field and a Shift_JIS page. Nothing here is of a language the app was told of.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { WORLD } from "../forms/world.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";
import { WORLD_FORMS } from "./world-answers.ts";

const forms = await startFormServer();
after(() => forms.close());

for (const name of WORLD)
  void test(`a form in ${name} is filled the way its country writes it`, LIMIT, async () => {
    const { steps, kept, rewrites = [] } = WORLD_FORMS[name];
    const address = forms.pageUrl(`world/${name}`);
    const done = await actsInHost(freshFolder(`world-${name}`), address, steps);
    assert.equal(done.answers.length, steps.length);
    const failed = done.answers.flatMap((answer, at) => {
      const step = steps[at];
      const rewritten = rewrites.includes(step?.name ?? "") ? { rewritten: true } : {};
      const expected = JSON.stringify({ acted: true, ...rewritten });
      return JSON.stringify(answer) === expected ? [] : [[step?.name, answer]];
    });
    assert.deepEqual(failed, []);
    assert.deepEqual(done.kept, kept);
    assert.deepEqual(
      forms.requests.filter(({ submit }) => submit),
      [],
    );
  });
