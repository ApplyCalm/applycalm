// The person's own Submit in one tab while the agent works in another, on real Chromium tabs with
// no playbook (ARCHITECTURE §4.4). The counting itself is tested in packages/browser-engine.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsApartInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

void test(
  "the person's Submit counts beside an act of the agent's in a tab that cannot reach the form",
  LIMIT,
  async () => {
    const folder = freshFolder("acts-apart");
    assert.deepEqual(await actsApartInHost(folder, forms.pageUrl("acts-apart")), {
      besideApart: "sent",
      besideNear: "held",
      besideItself: "held",
      afterNone: "sent",
      afterApart: "sent",
      afterNear: "held",
      afterMoved: "held",
      afterAsked: "held",
      afterLeft: "held",
      workerAfterNone: "sent",
      workerAfterNear: "stopped",
      workerAfterApart: "stopped",
      workerAfterOk: "sent",
      afterAround: "sent",
      afterInside: "held",
      afterMore: "held",
      afterWithin: "held",
      afterFrameMoved: "held",
      afterTabbed: "held",
      afterCrash: "sent",
      afterOrphan: "held",
      afterEmpty: "held",
      afterCompany: "sent",
      afterSister: "held",
      // No end of the guard's own list. These two are names of one company.
      shared: ["co.fr", "example.com"],
    });
    const sent = forms.requests.filter(({ method }) => method === "POST");
    assert.deepEqual(
      sent.map(({ path }) => path),
      Array.from({ length: 8 }, () => "/applications"),
    );
  },
);
