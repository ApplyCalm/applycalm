// The pages whose list no agent reads (ARCHITECTURE §6.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPrivatePage, ownPageRefused, personIn } from "../src/private-page.ts";

const at = (path: string) => `https://jobs.example.com${path}`;
const refused = (addresses: readonly string[]) => {
  for (const address of addresses) assert.ok(isPrivatePage(address), address);
};
const read = (addresses: readonly string[]) => {
  for (const address of addresses) assert.ok(!isPrivatePage(address), address);
};

void test("messages, network and account pages are not read, on any site and in any language", () => {
  refused(
    [
      "/messaging/thread/2/",
      "/messages",
      "/messages.php",
      "/my-messages",
      "/inbox?x=1",
      "/index.php?page=inbox",
      "/app?view=/account/settings",
      "/mynetwork/",
      "/my-network",
      "/notifications/",
      "/account/security",
      "/settings",
      "/jobs/settings/security",
      "/careers/account/security",
      "/careers/profile",
      "/en/user/profile/edit",
      "/login",
      "/#/messages/4",
      "/#/messages?tab=unread",
      "/app#!/home?page=inbox",
      "/%D8%A7%D9%84%D8%B1%D8%B3%D8%A7%D8%A6%D9%84",
    ].map(at),
  );
  refused(["https://mail.example.com/", "https://accounts.example.com/x"]);
  read(
    [
      "/jobs/search?keywords=network%20engineer",
      "/jobs/network-engineer",
      "/careers/account-manager",
      "/jobs?q=inbox",
      "/",
      "/message-in-a-bottle-ltd/jobs",
      "/profile/kestrel-maps/jobs",
    ].map(at),
  );
});

void test("a word for the person written onto a private one changes nothing", () => {
  refused(["/mypreferences", "/mymessages", "/mysettings", "/myinbox", "/myprofile"].map(at));
  read(["/myjobs", "/jobs/mysql-engineer"].map(at));
});

void test("a name that ends in the word for jobs is still a person's", () => {
  refused(["/in/김채용", "/profile/佐藤求人", "/@김채용"].map(at));
  read(["/company/in/채용공고", "/profile/kestrel/求人一覧", "/채용/security"].map(at));
});

void test("a person's own page and a search for people are not read", () => {
  refused(
    [
      "/in/rana-example",
      "/in/rana-example-recruiter/",
      "/search/results/people/?keywords=maps",
      "/company/kestrel-maps/people/",
      "/user/rana",
      "/@rana",
    ].map(at),
  );
  refused(["https://profile.example.com/rana", "https://de.profile.example.co.uk/"]);
  read(["/in/jobs", "/in/en/search", "/in/search?q=maps", "/people/jobs"].map(at));
});

void test("a country in the host is no account", () => {
  read(
    ["id", "me", "my", "in", "de", "eg", "sa", "br"].map(
      (country) => `https://${country}.example.com/jobs?q=maps`,
    ),
  );
  read(["https://id.example.com/lowongan", "https://www.example.co.id/lowongan"]);
  refused(["https://id.example.com/signin", "https://id.example.com/settings"]);
});

void test("a field of work below the jobs of a site is a list, in each language", () => {
  read(
    [
      "/jobs/security",
      "/careers/payments",
      "/jobs/billing",
      "/jobs/network",
      "/karriere/security",
      "/%D9%88%D8%B8%D8%A7%D8%A6%D9%81/security",
      "/jobs/accounts",
    ].map(at),
  );
  refused(["/payments/jobs-paid", "/jobs/messages", "/jobs/alerts"].map(at));
  refused(["https://www.example.com/security", "https://example.com/wallet"]);
});

void test("the word for jobs in the host counts as one before the path", () => {
  read([
    "https://jobs.example.co/checkout",
    "https://careers.example.com/wallet",
    "https://jobs.example.com/#/network",
  ]);
  refused([
    "https://jobs.example.com/checkout/orders",
    "https://jobs.example.com/messages",
    "https://jobs.example.com/account",
    "https://jobs.example.com/app?page=security",
    "https://jobs.example.com/in/rana-example",
  ]);
});

void test("a host that is a mailbox or a chat is not read", () => {
  refused([
    "https://mail.example.com/u/0",
    "https://chat.example.com/jobs",
    "https://messages.example.com/web",
    "https://www.messenger.com/t/1",
    "https://web.whatsapp.com/",
    "https://web.telegram.org/k/",
  ]);
  read(["https://careers.whatsapp.com/", "https://telegram.org/jobs", "https://mail.example/jobs"]);
});

void test("a word that only holds the one for jobs opens no private page", () => {
  refused(
    [
      "/jobseeker/messaging/thread/2",
      "/recruiter/messaging",
      "/jobs/messaging",
      "/jobseeker/billing/invoices",
      "/jobseeker/security",
      "/job-seeker/security",
      "/recruiting/billing",
      "/jobs/billing/invoices",
      "/jobs/people/rana-example",
      "/recruiter/in/rana-example",
      "/in/jobina-example",
      "/account/jobseeker",
      "/profile/recruiter-details",
      "/app?view=/jobseeker/security",
    ].map(at),
  );
  refused(["https://accounts.example.com/jobseeker"]);
  read(
    [
      "/profile/kestrel-maps/stellenangebote",
      "/job-search/in/berlin",
      "/open-positions/security",
      "/en/jobs/security",
    ].map(at),
  );
});

void test("a page about the person may be read for their CV, and nothing around it", () => {
  const own = [
    "/in/rana-example/",
    "/in/rana-example/details/experience/",
    "/@rana",
    "/profile",
    "/me",
    "/people/rana-example",
    "/users/rana?tab=repositories",
    "/about",
    "/",
  ].map(at);
  for (const address of own) assert.ok(!ownPageRefused(address), address);
  const around = [
    "/messaging/thread/2/",
    "/mynetwork/",
    "/in/rana-example/connections",
    "/connections",
    "/feed/",
    "/search/results/people/",
    "/in/rana-example/recent-activity/comments",
    "/in/rana-example/recent-activity/all/",
    "/settings/profile",
    "/account",
    "/login",
    "/#/messages/4",
    "/app?view=/account/settings",
    "/notifications",
  ].map(at);
  for (const address of around) assert.ok(ownPageRefused(address), address);
  for (const address of ["https://mail.example.com/", "https://accounts.example.com/me"])
    assert.ok(ownPageRefused(address), address);
  assert.ok(ownPageRefused("https://web.whatsapp.com/"));
});

void test("one person's page is told from another's by its address, on any site", () => {
  const people = {
    "/in/rana-example/": "in/rana-example",
    "/in/rana-example/details/experience/": "in/rana-example",
    "/in/Omar-Example": "in/omar-example",
    "/@rana/work": "@rana",
    "/profile/12": "profile/12",
    "/profile": undefined,
    // These name a kind of page, or a language, and no person.
    "/profile/view": undefined,
    "/in/en/rana": undefined,
    "/rana": undefined,
    "/about": undefined,
  };
  for (const [path, person] of Object.entries(people)) assert.equal(personIn(at(path)), person);
});
