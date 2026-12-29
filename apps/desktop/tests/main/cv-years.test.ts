// Which years the text of a CV writes, and which end of a job is asked about (ARCHITECTURE §7,
// step 1). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { proposal, read, ROLE } from "./cv-said-setup.ts";

const ended = (endDate: string, words: string) => {
  const { proposal: kept, openEnds } = read(
    proposal([{ ...ROLE, startDate: null, endDate }]),
    `Support engineer at Orchard Lane\n${words}`,
  );
  return [kept.entries[0]?.endDate, openEnds["orchard"]];
};

void test("the short end of a range is read, and an end nobody wrote is asked about", () => {
  assert.deepEqual(ended("2021", "2019-21"), ["2021", undefined]);
  assert.deepEqual(ended("2021", "2019–21"), ["2021", undefined]);
  assert.deepEqual(ended("2021", "'19 to '21"), ["2021", undefined]);
  // Never "to now": the person says how it stands.
  assert.deepEqual(ended("2021", "2019 for two years"), ["2021", "2021"]);
  assert.deepEqual(ended("1921", "2019-21"), ["1921", "1921"]);
});

void test("the day of a date is no end of a range", () => {
  for (const words of ["2001-05-17", "05/2001-06/2003"])
    assert.deepEqual(ended("2005", words)[1], "2005", words);
  for (const words of ["2001-05-2003-08", "2001/05-2020/12", "2001.05-2003.08"])
    assert.deepEqual(ended("2005", words)[1], "2005", words);
  assert.deepEqual(ended("2011", "2008-11/2012-2015"), ["2011", undefined]);
  assert.deepEqual(ended("2017", "01/05/2001-17/06/2003")[1], "2017");
  assert.deepEqual(ended("2011", "2008-11/2012-15"), ["2011", undefined]);
  assert.deepEqual(ended("2006", "05/2001-06/2003"), ["2006", "2006"]);
  assert.deepEqual(ended("2021", "2019-21/2022-24"), ["2021", undefined]);
});

void test("the month that starts or ends a range is no year", () => {
  for (const words of [
    "2001-05 to 2003-08",
    "2001-05 - 2003-08",
    "2001/05 – 2003/08",
    "2001-05 hasta 2003-08",
    "2001-05 up to 2003-08",
    "2001-05 / 2003-08",
    "2001-05 - Aug 2003",
    "2001-05 - 08/2003",
    "2001-05 to now",
    "2001-05 - present",
  ])
    assert.deepEqual(ended("2005", words), ["2005", "2005"], words);
  for (const words of [
    "2001-05 to 2003-08",
    "May 2001 - 2003-08",
    "2001 to 2003-08",
    "2001-05 through 2003-08",
    "2001-05 up to 2003-08",
    "2001-05 / 2003-08",
    "May '01 - 2003-08",
  ])
    assert.deepEqual(ended("2008", words), ["2008", "2008"], words);
  assert.deepEqual(ended("2003-08", "2001-05 to 2003-08"), ["2003-08", undefined]);
  // The short end of a range stays one where nothing says that it is a month.
  assert.deepEqual(ended("2011", "Clerk - 2008-11, then 2012-15"), ["2011", undefined]);
  for (const words of ["2008-11 and 2012-15", "Engineer 2 - 2008-11", "Phase 2a 2008-11"])
    assert.deepEqual(ended("2011", words), ["2011", undefined], words);
  for (const words of [
    "2009-10 - Support engineer, Orchard Lane",
    "2009-10 – three years in customer support",
    "In 2009-10 a team of four",
    "Taught in 2009-10 and 2011-12",
  ])
    assert.deepEqual(ended("2010", words), ["2010", undefined], words);
  assert.deepEqual(ended("2024", "2019-21 - 2022-24"), ["2024", undefined]);
});

void test("a month before an open end, or beside a date in any form, is no year", () => {
  for (const words of [
    "2008-11 - حتى الآن",
    "2008-11 to date",
    "2008-11 - ongoing",
    "2008-11 to the present",
    "2008-11 through present",
    "2008-11 -- 2012-05",
    "2008-11 → 2012-05",
    "2008-11 - تشرين الثاني 2012",
    "2008-11 - 15/08/2012",
    "2008-11 to 31.08.2012",
    "2008-11 - '12",
    "2008-11/2012-05",
    "2008 / 11 to 2012 / 05",
  ])
    assert.deepEqual(ended("2011", words), ["2011", "2011"], words);
  for (const words of [
    "2001-05/2003-08",
    "2001 / 05 to 2003 / 08",
    "May 2001 through 2003-08",
    "05/2001 hasta 2003-08",
    "2001-05 -- 2003-08",
  ])
    assert.deepEqual(ended("2008", words), ["2008", "2008"], words);
  for (const words of [
    "2009-10 - Presentation designer",
    "2009-10 – Presenter, Orchard Radio",
    "2009-10 - currently consulting",
    "2009-10 - 12000 customers served",
    "2009-10 - ISO 9001",
    "2009-10 و 2011-12",
    "2009-10 et 2011-12",
    "2009-10 und 2011-12",
    "2009-10 y 2011-12",
  ])
    assert.deepEqual(ended("2010", words), ["2010", undefined], words);
});

/** The dates that stay of a job, and the end that is asked about. */
const asked = (startDate: string, endDate: string, words: string) => {
  const found = read(
    proposal([{ ...ROLE, startDate, endDate }]),
    `Support engineer at Orchard Lane\n${words}`,
  );
  const [entry] = found.proposal.entries;
  return [entry?.startDate, entry?.endDate, found.openEnds["orchard"]];
};

void test("an end before the start is asked about, though the text writes both", () => {
  const both = "Worked here from 2020 to 2021.";
  assert.deepEqual(asked("2021", "2020", both), ["2021", "2020", "2020"]);
  const since = "Worked here since 2021. Trained elsewhere in 2020.";
  assert.deepEqual(asked("2021", "2020", since), ["2021", "2020", "2020"]);
  const months = "05/2021 to 03/2021";
  assert.deepEqual(asked("2021-05", "2021-03", months), ["2021-05", "2021-03", "2021-03"]);
  assert.deepEqual(asked("2020", "2021", both), ["2020", "2021", undefined]);
  // A year alone may hold the month beside it.
  assert.deepEqual(asked("2021-03", "2021", "03/2021 to 2021"), ["2021-03", "2021", undefined]);
  assert.deepEqual(asked("2021", "2021-03", "2021 to 03/2021"), ["2021", "2021-03", undefined]);
});
