// A turn of the agent does the same with a stream of its tab's pictures open as without one
// (ARCHITECTURE §8). Each run here is one that a test of its own checks in full. This file runs it
// with a viewer on every tab and without, and compares what it saw and what reached the site.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { PageName } from "../forms/page-names.ts";
import { type FormRequest, startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { type HostRun, unwatchedInHost, watchedInHost } from "./tab-host-run.ts";

const RUNS: readonly (readonly [run: HostRun, page: PageName, what: string])[] = [
  ["own-form", "own-form", "the agent answers a form no playbook knows"],
  ["steps", "steps", "the agent presses a form's step buttons"],
  ["holds", "holds", "the tab holds the forms that would leave after the agent's press"],
  ["typed-sends", "typed-sends", "the tab holds what a form sends as it is typed in"],
  ["typed-leaves", "typed-sends", "the tab holds what a form sends as an answer is left"],
  ["typed-besides", "typed-sends", "the tab holds what a form sends beside its other answers"],
  ["send-keys", "person-sends", "the person sends a form with a key"],
  ["takes", "takes", "the person takes the tab while the agent works"],
  ["frame-sites", "frame-sites", "the agent answers in frames of other sites"],
  ["labelled", "labelled", "the agent ticks boxes and gives files behind their labels"],
];

// A page of steps.html may send these once more or less as it is left, so steps.e2e.ts counts none.
const UNCOUNTED = /\/(?:saves|parts|flood|silent)$/;

const words = (some: readonly FormRequest[]) => some.map((one) => JSON.stringify(one)).toSorted();

/**
 * What reached the site: each different request, and each one that sends something as often as it
 * came. The browser asks for a page's worker again when it likes, so what it reads is not counted.
 * Two requests that leave a page at once arrive in either order.
 */
function reachedBy(requests: readonly FormRequest[]) {
  const sent = requests.filter(({ method, path }) => method !== "GET" && !UNCOUNTED.test(path));
  return { each: [...new Set(words(requests))], sent: words(sent) };
}

/** Runs `body` on a form server of its own, and gives what it saw, what was sent and how long it took. */
async function timed<A>(t: TestContext, page: PageName, body: (address: string) => Promise<A>) {
  const forms = await startFormServer();
  t.after(() => forms.close());
  const address = forms.pageUrl(page);
  const started = performance.now();
  const saw = await body(address);
  const took = Math.round(performance.now() - started);
  return { saw, reached: reachedBy(forms.requests), took, port: new URL(address).port };
}

/** What a run saw, with the name of its server that every run shares. */
const sameName = (saw: unknown, port: string): unknown =>
  JSON.parse(JSON.stringify(saw).replaceAll(`:${port}`, ":port"));

for (const [run, page, what] of RUNS)
  void test(`with a stream open, ${what} as without one`, LIMIT, async (t) => {
    const [alone, watched] = await Promise.all([
      timed(t, page, (address) => unwatchedInHost(freshFolder(`${run}-alone`), address, run)),
      timed(t, page, (address) => watchedInHost(freshFolder(`${run}-watched`), address, run)),
    ]);
    const { seen, came } = watched.saw;
    t.diagnostic(`${run}: ${alone.took} ms alone, ${watched.took} ms watched`);
    t.diagnostic(`${run}: ${came.join(", ")} pictures of each tab`);
    assert.deepEqual(sameName(seen, watched.port), sameName(alone.saw, alone.port));
    assert.deepEqual(watched.reached, alone.reached);
    // Many pictures came, so there was a stream to compare with.
    assert.ok(Math.max(...came) > 5, `the largest stream gave ${Math.max(...came)} pictures`);
  });
