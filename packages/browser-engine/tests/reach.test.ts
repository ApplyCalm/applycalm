// Which frames of a page never tie it to another one (ARCHITECTURE §4.4). What frames and tabs reach
// is tested on real ones in apps/desktop/tests/e2e/acts-apart.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isCaptcha } from "../src/reach.ts";

void test("a CAPTCHA's frame is told from a form or a search on a host that ends the same", () => {
  const captchas = [
    "https://www.google.com/recaptcha/api2/anchor?k=1",
    "https://www.google.com/recaptcha/enterprise/bframe",
    "https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/turnstile",
    "https://recaptcha.google.com/recaptcha/api2/bframe",
  ];
  const others = [
    "https://docs.google.com/forms/d/e/1/viewform",
    "https://www.google.com/search?q=recaptcha/",
    "https://www.google.com.example/recaptcha/api2/anchor",
    "http://www.google.com/recaptcha/api2/anchor",
    "https://careers.cloudflare.com/",
  ];
  assert.deepEqual(captchas.map(isCaptcha), [true, true, true, true]);
  assert.deepEqual(others.map(isCaptcha), [false, false, false, false, false]);
});
