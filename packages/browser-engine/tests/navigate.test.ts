// A move asks the tab's resolver whether the page it opens is on the public web (ARCHITECTURE
// §4.4), and that lookup ends at the move's limit, as its load does.
import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { Resolver } from "node:dns/promises";
import { once } from "node:events";
import { test } from "node:test";
import {
  addressesOf,
  afterLoad,
  directOf,
  everyOnWeb,
  movedTo,
  publicOrFailed,
} from "../src/navigate.ts";

void test("a lookup that gets no answer fails the move at its limit, as a load that gets none does", async () => {
  // A name server on this computer that hears every question and answers none.
  const silent = createSocket("udp4");
  silent.bind(0, "127.0.0.1");
  await once(silent, "listening");
  // The resolver gives up on its own after 2 s, long past the move's limit.
  const resolver = new Resolver({ timeout: 2_000, tries: 1 });
  resolver.setServers([`127.0.0.1:${silent.address().port}`]);
  const resolve = async (host: string) => resolver.resolve4(host);
  try {
    const unanswered = await publicOrFailed("https://jobs.orchard-lane.example/", resolve, 50);
    assert.deepEqual(unanswered, { failed: "ERR_TIMED_OUT" });
    assert.equal(await publicOrFailed("http://10.20.30.40/jobs", resolve, 50), false);
  } finally {
    resolver.cancel();
    silent.close();
  }
});

// Question 87 ends the turn at a host ApplyCalm could not check that answered the load, and
// Question 77 keeps a host no lookup finds a dead link where a load failed at it.
void test("a move ends the turn at a host no lookup finds that answered, and is a dead link where a load failed", () => {
  const opened = { opened: { address: "https://jobs.orchard-lane.example/", title: "Jobs" } };
  const gone = { failed: "ERR_NAME_NOT_RESOLVED" };
  const off = { refused: "not_public" };
  assert.deepEqual(movedTo(opened, false, true, gone), off);
  // A page's script may send the tab to a dead host as the page it left opens.
  assert.deepEqual(movedTo(opened, false, gone, true), gone);
  assert.deepEqual(movedTo(gone, false, gone, true), gone);
  // A dead link whose host's lookup failed another way, as offline, may be anywhere, as a read
  // of its page finds (council of off-web-ends).
  assert.deepEqual(movedTo(gone, false, { failed: "ERR_TIMED_OUT" }, true), off);
  assert.deepEqual(movedTo(opened, false, { failed: "ERR_INTERNET_DISCONNECTED" }, true), off);
  assert.deepEqual(movedTo(opened, false, true, true), opened);
  // An address off the public web, on the way or opened, refuses the move however the rest went.
  assert.deepEqual(movedTo(opened, false, false, gone), off);
  assert.deepEqual(movedTo(opened, true, gone, false), off);
  assert.deepEqual(movedTo(opened, true, true, true), { failed: "ERR_TOO_MANY_REDIRECTS" });
  // A host that answered and no lookup finds ends the turn however often the tab was sent on.
  assert.deepEqual(movedTo(opened, true, true, gone), off);
  assert.deepEqual(movedTo(opened, true, gone, true), { failed: "ERR_TOO_MANY_REDIRECTS" });
});

const sent = (url: string, defaultPrevented = false) => ({
  url,
  isMainFrame: true,
  defaultPrevented,
  redirect: false,
});
/** A send by a redirect, as Chromium's own move to an https address is. */
const redirected = (url: string) => ({ ...sent(url), redirect: true });
const dead = (url: string) => ({ url, why: "ERR_NAME_NOT_RESOLVED", afterLimit: false });

// A host may answer one load and fail the next as its name does not resolve, as one whose lookup
// changed during the move does, and it answered all the same (council of off-web-ends).
void test("an address the tab was sent to more often than a load failed there as no lookup finds it answered", () => {
  const [job, back, gone] = [
    "https://jobs.orchard-lane.example/",
    "https://hr.orchard-lane.example/",
    "https://old.orchard-lane.example/",
  ];
  assert.deepEqual(addressesOf([sent(job), sent(back), sent(job)], [dead(job)]), {
    failed: [job],
    reached: [job, back],
  });
  // Sent once and failed there as no lookup finds it, an address is a dead link and no more.
  assert.deepEqual(addressesOf([sent(job), sent(gone)], [dead(gone)]), {
    failed: [gone],
    reached: [job],
  });
  // A move a listener stopped asked nothing of the host.
  assert.deepEqual(addressesOf([sent(job), sent(gone, true), sent(gone)], [dead(gone)]), {
    failed: [gone],
    reached: [job],
  });
  // A load that failed another way may have reached the host, as one a proxy answered.
  assert.deepEqual(
    addressesOf([sent(job)], [{ url: job, why: "ERR_TIMED_OUT", afterLimit: false }]),
    {
      failed: [],
      reached: [job],
    },
  );
});

void test("a failed lookup past the send limit cannot cancel an earlier answer at the same address", () => {
  const job = "https://jobs.orchard-lane.example/";
  const later = "https://later.orchard-lane.example/";
  const late = [job, later].map((url) => ({ ...dead(url), afterLimit: true }));
  const earlier = [sent(job)];
  assert.deepEqual(addressesOf(earlier, late), { failed: [job, later], reached: [job] });
  assert.deepEqual(addressesOf(earlier, [dead(job), ...late]), {
    failed: [job, later],
    reached: [],
  });
});

void test("an http address Chromium sends on to its https address itself is not asked", () => {
  // A name Chromium opens only by https, as every .dev name, is sent on before any lookup, so a
  // dead link there is one request (council of off-web-ends).
  const [job, plain, secure] = [
    "https://jobs.orchard-lane.example/",
    "http://gone.dev:8080/jobs/12",
    "https://gone.dev:8080/jobs/12",
  ];
  const direct = new Set([plain, "http://gone.dev/jobs/12"]);
  assert.deepEqual(
    addressesOf([sent(job), sent(plain), redirected(secure)], [dead(secure)], direct),
    {
      failed: [secure],
      reached: [job],
    },
  );
  // On port 80 the https address is on 443, the default, which its address leaves out.
  const [bare, upgraded] = ["http://gone.dev/jobs/12", "https://gone.dev/jobs/12"];
  assert.deepEqual(
    addressesOf([sent(job), sent(bare), redirected(upgraded)], [dead(upgraded)], direct),
    {
      failed: [upgraded],
      reached: [job],
    },
  );
});

void test("an http address a proxy takes is asked, though the tab goes on to its https address", () => {
  // A site a proxy reaches by http alone may answer by sending the tab on to its https address,
  // which no lookup finds, as Chromium's own move there does (council of off-web-ends).
  const [job, plain, secure] = [
    "https://jobs.orchard-lane.example/",
    "http://proxied.example:8080/jobs/12",
    "https://proxied.example:8080/jobs/12",
  ];
  assert.deepEqual(
    addressesOf([sent(job), sent(plain), redirected(secure)], [dead(secure)], new Set()),
    {
      failed: [secure],
      reached: [job, plain],
    },
  );
});

void test("an http page whose own script sends the tab on to its https address answered", () => {
  // Chromium's own move to https is a redirect of the request, so a page that loaded and sent the
  // tab on by its script, or a send a listener stopped between the two, is no such move (council
  // of off-web-ends).
  const [job, plain, secure] = [
    "https://jobs.orchard-lane.example/",
    "http://flaky.example/apply",
    "https://flaky.example/apply",
  ];
  const direct = new Set([plain]);
  assert.deepEqual(addressesOf([sent(job), sent(plain), sent(secure)], [dead(secure)], direct), {
    failed: [secure],
    reached: [job, plain],
  });
  const mail = sent("mailto:jobs@flaky.example", true);
  assert.deepEqual(
    addressesOf([sent(job), sent(plain), mail, redirected(secure)], [dead(secure)], direct),
    { failed: [secure], reached: [job, plain] },
  );
});

/** A proxy script that never answers. */
const never = () => new Promise<string>(() => undefined);

/** A lookup that finds no gone.* name, and fails every other another way, as offline. */
const failing = async (host: string): Promise<string[]> => {
  const why = host.startsWith("gone.") ? "ERR_NAME_NOT_RESOLVED" : "ERR_NAME_RESOLUTION_FAILED";
  throw new Error(`net::${why}`);
};

void test("the final DNS lookup starts while the proxy decision is still pending", async () => {
  const plain = "http://gone.dev/jobs/12";
  const secure = "https://gone.dev/jobs/12";
  const trace = { sent: [sent(plain), redirected(secure)], failed: [dead(secure)], over: false };
  const proxy = Promise.withResolvers<string>();
  const asked: string[] = [];
  const resolve = (host: string) => {
    asked.push(host);
    proxy.resolve("DIRECT");
    return failing(host);
  };
  const gone = { failed: "ERR_NAME_NOT_RESOLVED" };
  const result = await afterLoad(gone, trace, { resolve, proxyOf: () => proxy.promise }, 50);
  assert.deepEqual(result, gone);
  assert.deepEqual(asked, ["gone.dev"]);
  const throughProxy = await afterLoad(gone, trace, { resolve, proxyOf: never }, 50);
  assert.deepEqual(throughProxy, { refused: "not_public" });
  assert.deepEqual(asked, ["gone.dev", "gone.dev"]);
});

void test(
  "an address whose proxy no answer names by the move's limit is one a proxy takes",
  { timeout: 5_000 },
  async () => {
    // A proxy script may never answer, and the move ends at its limit as a lookup does, with the
    // address asked, so a dead link there ends the turn (council of off-web-ends).
    const [plain, other] = ["http://proxied.example/jobs/12", "http://gone.dev/jobs/12"];
    assert.deepEqual(await directOf(never, [plain], 50), new Set());
    const ways = (url: string) => (url === other ? Promise.resolve("DIRECT") : never());
    assert.deepEqual(await directOf(ways, [plain, other], 50), new Set([other]));
    assert.deepEqual(await directOf(async () => "PROXY 127.0.0.1:3128", [plain], 50), new Set());
  },
);

void test("a lookup that failed another way ends the turn, in whichever order the dead addresses come", async () => {
  // A host no lookup finds is a dead link, and one whose lookup failed otherwise may be anywhere,
  // so the second decides however the move noted them (council of off-web-ends).
  const [gone, unsure] = [
    "https://gone.orchard-lane.example/",
    "https://unsure.orchard-lane.example/",
  ];
  const opened = { opened: { address: "https://jobs.orchard-lane.example/", title: "Jobs" } };
  for (const order of [
    [gone, unsure],
    [unsure, gone],
  ]) {
    const failedAt = await everyOnWeb(order, failing, 1_000);
    assert.deepEqual(
      movedTo(opened, false, failedAt, true),
      { refused: "not_public" },
      String(order),
    );
  }
});
