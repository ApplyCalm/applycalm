import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clock,
  clockOrDay,
  compact,
  count,
  dayAndClock,
  dayAndSecond,
  dayMonth,
  dollars,
  duration,
  elapsedShort,
  isolated,
  kilobytes,
  localeOf,
  megabytes,
  money,
  moneyRange,
  monthYear,
  nextElapsedRead,
  offersDigits,
  percent,
  sinceShort,
  snoozeEnd,
  untilElapsedChanges,
  year,
  yearTyped,
} from "../../src/renderer/format.ts";

// Tuesday 1 December 2026, 11:20, on this machine's clock.
const now = new Date(2026, 11, 1, 11, 20);
const earlier = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

void test("a change under an hour ago shows minutes, under a day hours", () => {
  assert.equal(sinceShort(earlier(2), now, "en"), "2m");
  assert.equal(sinceShort(earlier(0), now, "en"), "0m");
  assert.equal(sinceShort(earlier(150), now, "en"), "2h");
});

void test("a change dated after now, as after the clock was set back, reads as just made", () => {
  for (const minutes of [-3, -150, -3 * 24 * 60])
    assert.equal(sinceShort(earlier(minutes), now, "en"), "0m");
});

void test("a change from an earlier day this week shows the weekday, an older one the date", () => {
  assert.equal(sinceShort(new Date(2026, 10, 30, 16, 40), now, "en"), "Mon");
  assert.equal(sinceShort(new Date(2026, 10, 17, 9, 0), now, "en"), "Nov 17");
});

void test("each form follows the language", () => {
  assert.equal(sinceShort(new Date(2026, 10, 30, 16, 40), now, "ar"), "الاثنين");
  assert.equal(dayMonth(new Date(2026, 11, 12), "ar"), "12 ديسمبر");
  assert.equal(clock(new Date(2026, 11, 1, 9, 40), "en"), "9:40 AM");
  // Electron's ICU puts a plain space before the Arabic mark of the morning.
  assert.equal(clock(new Date(2026, 11, 1, 9, 40), "ar"), "9:40 ص");
  const when = new Date(2026, 11, 1, 9, 40);
  assert.match(dayAndClock(when, "en"), /^Dec 1, 2026, 9:40\sAM$/);
  assert.match(dayAndClock(when, "ar"), /2026.*9:40\sص$/);
});

void test("a duration, a date and a range of money are written in words and the language's marks", () => {
  assert.equal(duration(0, "en"), "0 sec");
  assert.equal(duration(0, "ar"), "0 ث");
  assert.equal(duration(60, "en"), "1 min");
  assert.equal(duration(134, "en"), "2 min, 14 sec");
  assert.equal(dayMonth(new Date(2026, 11, 12), "en"), "Dec 12");
  assert.equal(
    moneyRange({ low: 78_000, high: 92_000, currency: "EUR" }, "en"),
    "€78,000 – €92,000",
  );
});

void test("in Arabic, a range of money names its currency in words, with no symbol", () => {
  assert.equal(
    moneyRange({ low: 55_000, high: 65_000, currency: "GBP" }, "ar"),
    "55,000–65,000 جنيه إسترليني",
  );
  assert.equal(
    moneyRange({ low: 78_000, high: 92_000, currency: "EUR" }, "ar"),
    "78,000–92,000 يورو",
  );
});

void test("a range whose ends are the same is one exact amount", () => {
  const exact = { low: 30_000, high: 30_000, currency: "EUR" };
  assert.equal(moneyRange(exact, "en"), "€30,000");
  assert.equal(moneyRange(exact, "ar"), "30,000 يورو");
});

void test("in Arabic every number and date takes the digits the person chose", () => {
  const arab = localeOf("ar", "arab");
  const salary = { low: 55_000, high: 65_000, currency: "GBP" };
  const written = [
    sinceShort(earlier(5), now, arab),
    elapsedShort(earlier(5), now, arab) ?? "",
    dayMonth(now, arab),
    clock(now, arab),
    duration(125, arab),
    count(12_345, arab),
    money(55_000, "EGP", arab),
    moneyRange(salary, arab),
    year(2022, arab),
    percent(1.25, arab),
    megabytes(10, arab),
    kilobytes(184, arab),
  ];
  for (const text of written) assert.match(text, /[٠-٩]/);
  for (const text of written) assert.doesNotMatch(text, /[0-9]/);
  assert.equal(year(2022, arab), "٢٠٢٢");
  assert.equal(count(12_345, localeOf("ar", "latn")), "12,345");
});

void test("a year in a field has the four digits its form asks for", () => {
  const arab = localeOf("ar", "arab");
  assert.equal(yearTyped(2022, arab), "٢٠٢٢");
  assert.equal(yearTyped(999, arab), "٠٩٩٩");
  assert.equal(yearTyped(999, localeOf("en", "latn")), "0999");
});

void test("English has one form of digits, whatever was chosen for Arabic", () => {
  assert.equal(offersDigits("ar"), true);
  assert.equal(offersDigits("en"), false);
  assert.equal(count(12_345, localeOf("en", "arab")), "12,345");
});

void test("a time follows the form of the clock the person chose, in each language", () => {
  const evening = new Date(2026, 11, 1, 21, 5);
  assert.equal(clock(evening, localeOf("en", "latn", "language")), "9:05 PM");
  assert.equal(clock(evening, localeOf("en", "latn", "12")), "9:05 PM");
  assert.equal(clock(evening, localeOf("en", "latn", "24")), "21:05");
  assert.equal(clock(evening, localeOf("ar", "latn", "12")), "9:05 م");
  assert.equal(clock(evening, localeOf("ar", "latn", "24")), "21:05");
  assert.equal(clock(evening, localeOf("ar", "arab", "24")), "٢١:٠٥");
  // Midnight is 0 on the 24-hour clock, and the digits and the numbers stay as they were.
  assert.equal(clock(new Date(2026, 11, 1, 0, 7), localeOf("en", "latn", "24")), "00:07");
  assert.equal(count(12_345, localeOf("ar", "arab", "24")), "١٢٬٣٤٥");
});

void test("a person's own words set in the app's line keep their own direction, isolated", () => {
  // A CV named in Arabic and Latin letters, inside an English line, as the CV's chip shows it.
  assert.equal(isolated("CV دعم Support"), "⁨CV دعم Support⁩");
});

void test("a check under a minute ago has no count, then counts minutes, hours and days", () => {
  assert.equal(elapsedShort(earlier(0), now, "en"), null);
  assert.equal(elapsedShort(new Date(now.getTime() - 59_999), now, "en"), null);
  assert.equal(elapsedShort(earlier(1), now, "en"), "1m");
  assert.equal(elapsedShort(earlier(59), now, "en"), "59m");
  assert.equal(elapsedShort(earlier(60), now, "en"), "1h");
  // Yesterday evening is hours ago, where a list row would show the weekday.
  assert.equal(elapsedShort(earlier(23 * 60 + 59), now, "en"), "23h");
  assert.equal(elapsedShort(earlier(24 * 60), now, "en"), "1d");
  assert.equal(elapsedShort(earlier(9 * 24 * 60), now, "en"), "9d");
});

void test("a check dated after now, as when the clock is set back, reads as just made", () => {
  assert.equal(elapsedShort(earlier(-5), now, "en"), null);
  assert.equal(untilElapsedChanges(earlier(-5), now), 60_000);
  assert.equal(untilElapsedChanges(earlier(-5.5), now), 60_000);
});

void test("a time of today shows no day, and one of another day shows its own", () => {
  const at = new Date(2026, 11, 1, 9, 5);
  const before = new Date(2026, 10, 30, 23, 50);
  assert.equal(clockOrDay(at, now, "en"), clock(at, "en"));
  assert.equal(clockOrDay(before, now, "en"), dayAndClock(before, "en"));
  assert.equal(clockOrDay(before, now, "ar"), dayAndClock(before, "ar"));
});

void test("a snooze that ends today says its time, and a longer one the day", () => {
  const tonight = new Date(2026, 11, 1, 18, 30);
  const later = new Date(2026, 11, 2, 9, 0);
  assert.equal(snoozeEnd(tonight, now, "en"), clock(tonight, "en"));
  assert.equal(snoozeEnd(later, now, "en"), dayMonth(later, "en"));
});

/** Newer language data has a narrow space before AM and PM. */
const spaced = (text: string) => text.replaceAll("\u202F", " ");

void test("a moment to the second names its year only when it is another one", () => {
  const moment = new Date(2026, 10, 24, 23, 26, 7);
  assert.equal(spaced(dayAndSecond(moment, now, "en")), "Nov 24, 11:26:07 PM");
  const before = new Date(2025, 11, 31, 9, 5, 0);
  assert.equal(spaced(dayAndSecond(before, now, "en")), "Dec 31, 2025, 9:05:00 AM");
});

void test("the count changes at the next whole minute, hour or day since the check", () => {
  assert.equal(untilElapsedChanges(earlier(0), now), 60_000);
  assert.equal(untilElapsedChanges(new Date(now.getTime() - 61_500), now), 58_500);
  // 90 minutes ago reads 1h, until two hours have passed.
  assert.equal(untilElapsedChanges(earlier(90), now), 30 * 60_000);
  assert.equal(untilElapsedChanges(earlier(25 * 60), now), 23 * 60 * 60_000);
});

void test("the time is read again within a minute, so a computer that slept is not long behind", () => {
  assert.equal(nextElapsedRead(new Date(now.getTime() - 61_500), now), 58_500);
  assert.equal(nextElapsedRead(earlier(90), now), 60_000);
  assert.equal(nextElapsedRead(earlier(25 * 60), now), 60_000);
  assert.equal(nextElapsedRead(earlier(-5.5), now), 60_000);
});

void test("a month of the profile reads as a month and a year, whatever the clock's zone", () => {
  assert.equal(monthYear("2021-03", "en"), "Mar 2021");
  assert.equal(monthYear("2020-01", "en"), "Jan 2020");
});

void test("a year the profile keeps without a month reads as that year alone", () => {
  assert.equal(monthYear("2021", "en"), "2021");
  assert.equal(monthYear("2021", "ar"), year(2021, "ar"));
});

void test("a large count is short enough for a column", () => {
  assert.equal(compact(1_234_567, "en"), "1.23M");
  assert.equal(compact(950, "en"), "950");
  assert.equal(compact(18_200, "en"), "18.2K");
});

void test("a cost has cents, and one under a cent never reads as nothing", () => {
  assert.equal(dollars(12.5, "en"), "$12.50");
  assert.equal(dollars(0, "en"), "$0.00");
  assert.equal(dollars(0.0042, "en"), "$0.0042");
  assert.match(dollars(12.5, "ar"), /دولار/u, "a symbol would turn around in a right-to-left line");
});
