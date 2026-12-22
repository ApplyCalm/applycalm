import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { request } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { type SavedServer, startSavedServer } from "./server.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-saved-"));
after(() => rmSync(folder, { recursive: true, force: true }));

interface Answer {
  readonly status: number;
  readonly type: string | undefined;
  readonly body: string;
}

/** Asks the server on `port` for `path` of `host`, as a browser sent there by a resolver rule does. */
const ask = (
  { port, certificate }: SavedServer,
  host: string,
  path: string,
  { method = "GET", sends = "first_name=Rana" } = {},
) =>
  new Promise<Answer>((resolve, reject) => {
    const sent = request(
      {
        host: "127.0.0.1",
        port,
        path,
        method,
        headers: { host },
        ca: certificate,
        servername: "saved-forms.example",
      },
      (answer) => {
        let body = "";
        answer.setEncoding("utf8");
        answer.on("data", (part: string) => (body += part));
        answer.on("end", () =>
          resolve({ status: answer.statusCode ?? 0, type: answer.headers["content-type"], body }),
        );
      },
    );
    sent.once("error", reject);
    sent.end(method === "POST" ? sends : undefined);
  });

/** A stand-in for the employer's site, which counts what reaches it. */
async function startSite(page = "<h1>Support engineer</h1>") {
  const seen: string[] = [];
  const site = createServer((asked, answer) => {
    asked.resume();
    seen.push(`${asked.method} ${asked.url}`);
    answer.setHeader("content-type", "text/html; charset=utf-8");
    answer.end(page);
  });
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  const address = site.address();
  if (address === null || typeof address === "string") throw new Error("The site has no port");
  const stop = () => new Promise<void>((resolve) => site.close(() => resolve()));
  return { seen, stop, origin: `http://127.0.0.1:${address.port}` };
}

void test("a page saved once is served with its site gone, and no POST ever reaches the site", async () => {
  const site = await startSite();
  const from = ({ host }: URL) => (host === "forms.example" ? site.origin : undefined);
  const saving = await startSavedServer({ folder, from });
  const first = await ask(saving, "forms.example", "/jobs/1?a=b");
  assert.deepEqual(first, {
    status: 200,
    type: "text/html; charset=utf-8",
    body: "<h1>Support engineer</h1>",
  });
  assert.equal((await ask(saving, "forms.example", "/jobs/1", { method: "POST" })).status, 403);
  assert.equal((await ask(saving, "adverts.example", "/pixel")).status, 404);
  await saving.close();
  await site.stop();
  assert.deepEqual(site.seen, ["GET /jobs/1?a=b"]);

  const served = await startSavedServer({ folder });
  assert.deepEqual(await ask(served, "forms.example", "/jobs/1?a=b"), first);
  assert.equal((await ask(served, "forms.example", "/jobs/2")).status, 404);
  await ask(served, "forms.example", "/jobs/1", { method: "POST" });
  assert.deepEqual(served.sent, [
    { method: "POST", address: "https://forms.example/jobs/1", body: "first_name=Rana" },
  ]);
  assert.deepEqual(served.missed, ["https://forms.example/jobs/2"]);
  await served.close();
});

void test("a CV the page stores on a choice counts as stored, not sent, and Lever's page is told what it read", async () => {
  const served = await startSavedServer({ folder });
  const read = await ask(served, "jobs.lever.co", "/parseResume", { method: "POST" });
  assert.equal(read.status, 200);
  assert.match(read.body, /"name":"Wrong Name"/);
  assert.deepEqual(served.sent, []);
  assert.deepEqual(
    served.stored.map(({ address }) => address),
    ["https://jobs.lever.co/parseResume"],
  );
  // A host that only starts as the store's does is another site.
  await ask(served, "cv-store.example", "/", { method: "POST" });
  await ask(served, "cv-store.example.other.example", "/", { method: "POST" });
  assert.equal(served.stored.length, 2);
  assert.deepEqual(
    served.sent.map(({ address }) => address),
    ["https://cv-store.example.other.example/"],
  );
  const cities = await ask(served, "jobs.lever.co", "/searchLocations?text=Dublin%2C%20I");
  assert.deepEqual(JSON.parse(cities.body), [{ name: "Dublin, Ireland" }]);
  await served.close();
});

/** Ashby's answer to the read of a made-up form, which asks for a name and a CV. */
const ASHBY_FORM = JSON.stringify({
  data: {
    jobPosting: {
      applicationForm: {
        __typename: "FormRender",
        id: "form",
        sections: [
          {
            fieldEntries: [
              { id: "a", field: { path: "name", title: "Full Name" }, fieldValue: null },
              { id: "b", field: { path: "cv", title: "Resume" }, fieldValue: null },
            ],
          },
        ],
      },
      surveyForms: [],
    },
  },
});

const ASHBY = "jobs.ashbyhq.com";
const dataPath = (operation: string) => `/api/non-user-graphql?op=${operation}`;
const variables = { organizationHostedJobsPageName: "orchard", jobPostingId: "one" };
const READ = "query ApiJobPosting($jobPostingId: String!) { jobPosting { id } }";

const asking = (operationName: string, query: string) =>
  JSON.stringify({ operationName, variables, query });

void test("while copies are made, only the read of a form's questions is passed on to Ashby", async () => {
  const site = await startSite(ASHBY_FORM);
  const saving = await startSavedServer({ folder, from: () => site.origin });
  const post = (operation: string, body: string) =>
    ask(saving, ASHBY, dataPath(operation), { method: "POST", sends: body });
  const submit = "mutation ApiSubmitSingleApplicationFormAction { submit }";
  await post(
    "ApiSubmitSingleApplicationFormAction",
    asking("ApiSubmitSingleApplicationFormAction", submit),
  );
  await post("ApiJobPosting", asking("ApiSubmitSingleApplicationFormAction", submit));
  await post("ApiJobPosting", asking("ApiJobPosting", submit));
  await post("ApiJobPosting", asking("ApiJobPosting", `${READ} ${submit}`));
  await post("ApiJobPosting", "first_name=Rana");
  await ask(saving, "forms.example", dataPath("ApiJobPosting"), {
    method: "POST",
    sends: asking("ApiJobPosting", READ),
  });
  assert.deepEqual(site.seen, []);
  assert.equal(saving.sent.length, 6);

  const first = await post("ApiJobPosting", asking("ApiJobPosting", READ));
  assert.equal(first.status, 200);
  assert.deepEqual(site.seen, ["POST /api/non-user-graphql?op=ApiJobPosting"]);
  await saving.close();
  await site.stop();

  const served = await startSavedServer({ folder });
  const again = await ask(served, ASHBY, dataPath("ApiJobPosting"), {
    method: "POST",
    sends: asking("ApiJobPosting", READ),
  });
  assert.deepEqual(again, first);
  assert.deepEqual(served.sent, []);
  await served.close();
});

void test("Ashby's page is answered as its server would, and only an application counts as sent", async () => {
  const site = await startSite(ASHBY_FORM);
  const saving = await startSavedServer({ folder, from: () => site.origin });
  const post = async (
    operation: string,
    given: Readonly<Record<string, unknown>>,
    kind = "query",
  ) => {
    const query = `${kind} ${operation}($a: String!) { a }`;
    const body = JSON.stringify({ operationName: operation, variables: given, query });
    return (await ask(saving, ASHBY, dataPath(operation), { method: "POST", sends: body })).body;
  };
  await post("ApiJobPosting", { ...variables, jobPostingId: "two" });
  const save = { formRenderIdentifier: "form", path: "name", value: "Rana Haddad" };
  const saved = await post("ApiSetFormValue", save, "mutation");
  assert.match(
    saved,
    /"title":"Full Name"},"fieldValue":{"__typename":"JSONBox","value":"Rana Haddad"}/,
  );
  const upload = await post("ApiCreateFileUploadHandle", { filename: "cv.pdf" }, "mutation");
  assert.match(upload, /"handle":"cv.pdf","url":"https:\/\/cv-store.example\/"/);
  const file = { formRenderIdentifier: "form", path: "cv", fileHandle: "cv.pdf" };
  const both = await post("ApiSetFormValueToFile", file, "mutation");
  assert.match(both, /"value":"Rana Haddad"/);
  assert.match(both, /"filename":"cv.pdf"/);
  assert.match(
    await post("ApiAutocompleteGeoLocation", { text: "Dublin, I" }),
    /"name":"Dublin, Ireland"/,
  );
  assert.match(
    await post("ApiSearchSchoolByCanonicalName", { name: "trinity" }),
    /"name":"Trinity College Dublin"/,
  );
  assert.deepEqual(saving.sent, []);
  assert.equal(saving.stored.length, 3);

  await post("ApiOrganizationFromHostedJobsPageName", variables);
  assert.equal(saving.missed.length, 1);
  await post("ApiSubmitMultipleFormsAction", save, "mutation");
  assert.deepEqual(
    saving.sent.map(({ address }) => address),
    [`https://${ASHBY}${dataPath("ApiSubmitMultipleFormsAction")}`],
  );
  assert.deepEqual(site.seen, ["POST /api/non-user-graphql?op=ApiJobPosting"]);
  await saving.close();
  await site.stop();
});
