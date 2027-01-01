// The save of the sites' cookies and page storage as the app quits. The sessions are made up.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type KeptSession, savedSites } from "../../src/main/sites-saved.ts";

const LIMIT = { timeout: 20_000 };

/** A session that notes its save in `saves` under `name`, which ends as `cookies` does. */
function session(
  name: string,
  saves: string[],
  cookies: () => Promise<void> = async () => undefined,
  persistent = true,
): KeptSession {
  return {
    isPersistent: () => persistent,
    flushStorageData: () => void saves.push(name),
    clearStorageData: async () => undefined,
    cookies: { flushStore: cookies },
  };
}

const fails = (why: string) => async () => {
  throw new Error(why);
};

void test(
  "every session that keeps anything is saved, and none of memory alone",
  LIMIT,
  async () => {
    const saves: string[] = [];
    const sites = savedSites();
    sites.opened(session("window", saves));
    sites.opened(session("profile", saves));
    sites.opened(session("print", saves, undefined, false));
    assert.equal(await sites.save(), true);
    assert.deepEqual(saves, ["window", "profile"]);
  },
);

void test("one that fails leaves the others their time, and is told of once", LIMIT, async () => {
  const saves: string[] = [];
  const sites = savedSites();
  const slow = Promise.withResolvers<void>();
  const over: string[] = [];
  sites.opened(session("fails", saves, fails("Made-up full disk")));
  sites.opened(session("slow", saves, () => slow.promise));
  const save = sites.save().finally(() => over.push("over"));
  const told = assert.rejects(save, /Made-up full disk/);
  await new Promise(setImmediate);
  assert.deepEqual(over, [], "the slow one still has its time");
  slow.resolve();
  await told;
  assert.deepEqual(saves, ["fails", "slow"]);
});

void test("every failure of a save is in what it tells", LIMIT, async () => {
  const sites = savedSites();
  sites.opened(session("one", [], fails("Made-up first")));
  sites.opened(session("two", [], fails("Made-up second")));
  await assert.rejects(sites.save(), (error: unknown) => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors.map(String), ["Error: Made-up first", "Error: Made-up second"]);
    return true;
  });
});

void test(
  "a save that takes too long is no save, and its later failure rises nowhere",
  LIMIT,
  async () => {
    const risen: unknown[] = [];
    const rises = (error: unknown) => risen.push(error);
    process.on("unhandledRejection", rises);
    try {
      const sites = savedSites(1);
      const late = Promise.withResolvers<void>();
      sites.opened(session("late", [], () => late.promise));
      assert.equal(await sites.save(), false);
      late.reject(new Error("Made-up late failure"));
      await new Promise(setImmediate);
      assert.deepEqual(risen, []);
    } finally {
      process.off("unhandledRejection", rises);
    }
  },
);

void test("a profile the person removed is not saved", LIMIT, async () => {
  const saves: string[] = [];
  const sites = savedSites();
  const gone = session("gone", saves);
  sites.opened(gone);
  sites.opened(session("window", saves));
  sites.removed(gone);
  assert.equal(await sites.save(), true);
  assert.deepEqual(saves, ["window"]);
});

void test("an app that opened no session saved nothing", LIMIT, async () => {
  assert.equal(await savedSites().save(), false);
});
