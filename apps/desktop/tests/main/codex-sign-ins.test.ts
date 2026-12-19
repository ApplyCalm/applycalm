// The one Codex sign-in at a time, which Settings starts and cancels, and Remove ends in the account
// it removes before it deletes the account's home.
import assert from "node:assert/strict";
import { test } from "node:test";
import { codexSignIns, openSignInPage } from "../../src/main/codex-sign-ins.ts";
import {
  checkedSignIn,
  homeChangedOverview,
  probeCodexOverview,
} from "../../src/main/codex-settings.ts";

// Made-up account ids (AGENTS.md, rule 8).
const WORK = "codex-11111111-1111-4111-8111-111111111111";
const SIDE = "codex-22222222-2222-4222-8222-222222222222";

/** A sign-in that waits for the person until its signal ends it, then notes that it ended. */
const waiting = (ended: string[], name: string) => (signal: AbortSignal) =>
  new Promise<string>((resolve) => {
    signal.addEventListener("abort", () => {
      ended.push(name);
      resolve("cancelled");
    });
  });

/** Lets every step already due run, so a removal that does not wait has done its work. */
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

void test("Remove ends the sign-in to the account it removes, and waits for it to end", async () => {
  const signIns = codexSignIns();
  const ended: string[] = [];
  const side = signIns.run(SIDE, waiting(ended, "side"));
  await signIns.removing(WORK, async () => assert.deepEqual(ended, []));
  await signIns.removing(SIDE, async () => assert.deepEqual(ended, ["side"]));
  assert.equal(await side, "cancelled");
});

void test("a new sign-in ends the one before it, and Cancel ends the one running", async () => {
  const signIns = codexSignIns();
  const ended: string[] = [];
  const own = signIns.run(null, waiting(ended, "own"));
  const work = signIns.run(WORK, waiting(ended, "work"));
  assert.equal(await own, "cancelled");
  assert.deepEqual(ended, ["own"]);
  // The sign-in that ended first leaves the one after it to Remove.
  await signIns.removing(WORK, async () => assert.deepEqual(ended, ["own", "work"]));
  assert.equal(await work, "cancelled");
  const side = signIns.run(SIDE, waiting(ended, "side"));
  signIns.cancel();
  assert.equal(await side, "cancelled");
  assert.deepEqual(ended, ["own", "work", "side"]);
});

void test("Remove waits for a cancelled sign-in to the account that is still ending, though a newer one runs", async () => {
  const signIns = codexSignIns();
  const steps: string[] = [];
  // Codex keeps the home a while after the cancel, until the test lets it go.
  const letGo = Promise.withResolvers<void>();
  const work = signIns.run(WORK, async (signal) => {
    await new Promise<unknown>((aborted) => signal.addEventListener("abort", aborted));
    await letGo.promise;
    steps.push("work let the home go");
    return "cancelled";
  });
  const side = signIns.run(SIDE, waiting([], "side"));
  const removed = signIns.removing(WORK, async () => {
    steps.push("home deleted");
  });
  await settled();
  letGo.resolve();
  await removed;
  assert.deepEqual(steps, ["work let the home go", "home deleted"]);
  assert.equal(await work, "cancelled");
  signIns.cancel();
  assert.equal(await side, "cancelled");
});

void test("no sign-in to the account starts while Remove runs, and one may start once it ends, even when it failed", async () => {
  const signIns = codexSignIns();
  const ended: string[] = [];
  let started = false;
  const late = (signal: AbortSignal) => {
    started = true;
    return waiting(ended, "late")(signal);
  };
  await assert.rejects(
    signIns.removing(WORK, async () => {
      const refused = signIns.run(WORK, late);
      assert.equal(started, false);
      await assert.rejects(refused);
      throw new Error("The home could not be deleted.");
    }),
    { message: "The home could not be deleted." },
  );
  assert.equal(started, false);
  const again = signIns.run(WORK, waiting(ended, "again"));
  signIns.cancel();
  assert.equal(await again, "cancelled");
  assert.deepEqual(ended, ["again"]);
});

void test("no sign-in to the account starts until every Remove of it has ended, though the first one failed", async () => {
  const signIns = codexSignIns();
  const second = Promise.withResolvers<void>();
  let started = false;
  const late = (signal: AbortSignal) => {
    started = true;
    return waiting([], "late")(signal);
  };
  const removingStill = signIns.removing(WORK, () => second.promise);
  await assert.rejects(
    signIns.removing(WORK, async () => {
      throw new Error("The home could not be deleted.");
    }),
  );
  const refused = signIns.run(WORK, late);
  assert.equal(started, false);
  await assert.rejects(refused, { message: /is being removed/ });
  second.resolve();
  await removingStill;
  const again = signIns.run(WORK, late);
  signIns.cancel();
  assert.equal(await again, "cancelled");
  assert.equal(started, true);
});

void test("a quit ends every sign-in, waits until each has ended, and starts none after", async () => {
  const signIns = codexSignIns();
  const steps: string[] = [];
  // Codex keeps the work home a while after the cancel, until the test lets it go.
  const letGo = Promise.withResolvers<void>();
  const work = signIns.run(WORK, async (signal) => {
    await new Promise<unknown>((aborted) => signal.addEventListener("abort", aborted));
    await letGo.promise;
    steps.push("work ended");
    return "cancelled";
  });
  // The newer sign-in cancels the work one, which is still ending as the app quits.
  const own = signIns.run(null, waiting(steps, "own ended"));
  const quitting = signIns.quit().then(() => steps.push("quit"));
  await settled();
  assert.deepEqual(steps, ["own ended"]);
  letGo.resolve();
  await quitting;
  assert.deepEqual(steps, ["own ended", "work ended", "quit"]);
  assert.equal(await work, "cancelled");
  assert.equal(await own, "cancelled");
  let started = false;
  const late = signIns.run(SIDE, (signal) => {
    started = true;
    return waiting([], "late")(signal);
  });
  await assert.rejects(late, { message: /quitting/ });
  assert.equal(started, false);
});

void test("a quit with no sign-in running ends at once, and starts none after", async () => {
  const signIns = codexSignIns();
  await signIns.quit();
  await assert.rejects(signIns.run(WORK, waiting([], "late")), { message: /quitting/ });
});

void test("a quit waits for a Remove still deleting its home, and starts no Remove after", async () => {
  const signIns = codexSignIns();
  const steps: string[] = [];
  const deleting = Promise.withResolvers<void>();
  const removed = signIns.removing(WORK, async () => {
    await deleting.promise;
    steps.push("home deleted");
  });
  await settled();
  const quitting = signIns.quit().then(() => steps.push("quit"));
  await settled();
  assert.deepEqual(steps, []);
  deleting.resolve();
  await Promise.all([removed, quitting]);
  assert.deepEqual(steps, ["home deleted", "quit"]);
  let started = false;
  const late = signIns.removing(SIDE, async () => {
    started = true;
  });
  await assert.rejects(late, { message: /quitting/ });
  assert.equal(started, false);
});

void test("a quit still ends when the Remove it waited for fails", async () => {
  const signIns = codexSignIns();
  const deleting = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const removed = signIns.removing(WORK, () => {
    started.resolve();
    return deleting.promise;
  });
  await started.promise;
  const quitting = signIns.quit();
  // The quit is waiting on the Remove before it fails.
  await settled();
  deleting.reject(new Error("The home could not be deleted."));
  await assert.rejects(removed, { message: "The home could not be deleted." });
  await quitting;
});

// Made-up sign-in links: Settings copies the link of the sign-in running now, or opens it again.
const LINK = "https://auth.example.test/sign-in?state=made-up-1";
const OTHER_LINK = "https://auth.example.test/sign-in?state=made-up-2";

void test("the sign-in link expires before the account check starts", async () => {
  const signIns = codexSignIns();
  const changed = homeChangedOverview({
    binaryPath: null,
    configuredPath: null,
    selectedModel: null,
  });
  await signIns.run(WORK, (_signal, offer) =>
    checkedSignIn({
      sessions: signIns.sessions,
      method: "chatgpt",
      env: () => Promise.resolve({ CODEX_HOME: "/made-up" }),
      changed: () => changed,
      signIn: () => {
        offer(LINK);
        assert.equal(signIns.link(), LINK);
        return Promise.resolve("signedIn");
      },
      clearPage: () => offer(undefined),
      overview: () => {
        assert.equal(signIns.link(), undefined);
        return Promise.resolve(changed);
      },
    }),
  );
});

void test("the sign-in running now keeps the link Codex gave it, until it ends", async () => {
  const signIns = codexSignIns();
  const signedIn = Promise.withResolvers<string>();
  const work = signIns.run(WORK, (_signal, offer) => {
    offer(LINK);
    return signedIn.promise;
  });
  assert.equal(signIns.link(), LINK);
  signedIn.resolve("signedIn");
  assert.equal(await work, "signedIn");
  assert.equal(signIns.link(), undefined);
});

void test("a cancelled sign-in, or one a newer sign-in ended, leaves no link, though it is still ending", async () => {
  const signIns = codexSignIns();
  // Codex keeps the home a while after the cancel, until the test lets it go.
  const letGo = Promise.withResolvers<void>();
  const own = signIns.run(null, async (signal, offer) => {
    offer(LINK);
    await new Promise<unknown>((aborted) => signal.addEventListener("abort", aborted));
    await letGo.promise;
    offer(OTHER_LINK);
    return "cancelled";
  });
  signIns.cancel();
  assert.equal(signIns.link(), undefined);
  const work = signIns.run(WORK, waiting([], "work"));
  letGo.resolve();
  assert.equal(await own, "cancelled");
  // The newer sign-in has no link yet, and the one before it cannot give it one.
  assert.equal(signIns.link(), undefined);
  signIns.cancel();
  assert.equal(await work, "cancelled");
});

void test("a sign-in tells Settings whether the page Codex gave it opened", async () => {
  const signIns = codexSignIns();
  const told: boolean[] = [];
  await signIns.run(null, (signal, offer) =>
    openSignInPage(LINK, {
      signal,
      offer,
      open: async () => false,
      tell: (opened) => told.push(opened),
    }),
  );
  assert.deepEqual(told, [false]);
});

void test("a sign-in a newer one to its row ended while its page opened tells Settings nothing", async () => {
  const signIns = codexSignIns();
  const told: boolean[] = [];
  const { promise: opening, resolve: open } = Promise.withResolvers<boolean>();
  const older = signIns.run(null, (signal, offer) =>
    openSignInPage(LINK, {
      signal,
      offer,
      open: () => opening,
      tell: (opened) => told.push(opened),
    }),
  );
  const newer = signIns.run(null, waiting([], "newer"));
  open(false);
  await older;
  assert.deepEqual(told, []);
  assert.equal(signIns.link(), undefined);
  signIns.cancel();
  assert.equal(await newer, "cancelled");
});

void test("sign-out excludes all sign-ins and removals, even under another account name", async () => {
  const accounts = codexSignIns();
  const release = Promise.withResolvers<void>();
  const active = accounts.signOut(async (signal) => {
    await release.promise;
    return signal.aborted;
  });
  accounts.cancel();
  await assert.rejects(accounts.run(null, async () => "login"));
  await assert.rejects(accounts.removing(SIDE, async () => "removed"));
  await assert.rejects(accounts.signOut(async () => "again"));
  release.resolve();
  assert.equal(await active, false);
  assert.equal(await accounts.run(null, async () => "login"), "login");
  await accounts.removing(WORK, async () => {
    await assert.rejects(accounts.signOut(async () => "busy"));
  });
});

void test("sign-out is refused until a cancelled login finishes", async () => {
  const accounts = codexSignIns();
  const end = Promise.withResolvers<void>();
  const login = accounts.run(WORK, () => end.promise);
  accounts.cancel();
  await assert.rejects(accounts.signOut(async () => "overlap"));
  end.resolve();
  await login;
  assert.equal(await accounts.signOut(async () => "ready"), "ready");
});

void test("Quit cancels sign-out and waits for the process to release its home", async () => {
  const accounts = codexSignIns();
  const steps: string[] = [];
  const end = Promise.withResolvers<void>();
  const active = accounts.signOut(async (signal) => {
    await waiting(steps, "aborted")(signal);
    await end.promise;
    steps.push("released");
  });
  const quit = accounts.quit().then(() => steps.push("quit"));
  await settled();
  assert.deepEqual(steps, ["aborted"]);
  end.resolve();
  await Promise.all([active, quit]);
  assert.deepEqual(steps, ["aborted", "released", "quit"]);
  await assert.rejects(accounts.signOut(async () => "late"));
});

void test("Quit prevents a waiting sign-out check from launching another process", async () => {
  const controller = new AbortController();
  controller.abort();
  const input = {
    env: {},
    configuredPath: null,
    selectedModel: null,
    runsDir: "unused",
    binaryPath: null,
    signal: controller.signal,
  };
  await assert.rejects(probeCodexOverview(input), { name: "AbortError" });
});
