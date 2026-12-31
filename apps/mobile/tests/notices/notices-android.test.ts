// Notifications on a phone with Android, which Google brings. Made-up data only (AGENTS.md, rule 8).
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { NoticesWay } from "@applycalm/core/phone-link/notices";
import { Redacted, Schema } from "effect";
import { callsOf } from "../jobs/open-here.ts";
import { LIMIT } from "../link/phone-here.ts";
import { ANDROID, GOOGLE_TOKEN, NAMED, noticesHere, takes } from "./notices-here.ts";

const wayIn = Schema.decodeUnknownSync(NoticesWay);

void test(
  "a phone with Android tells the server its address at Google, and no lock screen",
  LIMIT,
  () =>
    noticesHere(async (now, guest) => {
      now.wants(true);
      const way = wayIn(await takes(guest));
      await now.says("on");
      const { change: _change, computers, ...told } = now.phone().state ?? {};
      deepEqual(told, { notices: GOOGLE_TOKEN, system: "android" });
      deepEqual(computers?.map(Redacted.value), [Redacted.value(way.key)]);
    }, ANDROID),
);

void test("a phone without Google's services says that none can come", LIMIT, () =>
  noticesHere(async ({ notices, server, says, system, wants }, guest) => {
    system.noGoogle = true;
    wants(true);
    await says("noGoogle");
    deepEqual([server.versions.size, callsOf(guest, "setNotices")], [0, []]);
    // They can come with an update of the phone.
    system.noGoogle = false;
    notices.front();
    await takes(guest);
    await says("on");
  }, ANDROID),
);

void test(
  "the phone asks the person only as they turn the switch, by the words of the app",
  LIMIT,
  () =>
    noticesHere(async (now) => {
      const { notices, says, system, wants } = now;
      system.allowed = false;
      wants(false);
      wants(true);
      await says("refused");
      notices.front();
      await notices.settled();
      notices.speaks("en", "Applications that need you");
      await notices.settled();
      equal(system.asked.at(-1)?.name, "Applications that need you");
      await now.restarts();
      await now.says("refused");
      const [first, ...others] = system.asked;
      deepEqual(first, { name: NAMED, now: true });
      ok(others.length >= 3 && others.every((asking) => !asking.now));
    }, ANDROID),
);
