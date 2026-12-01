// Made-up: the applications that are not in progress, saved for later, sent, or set aside.
import type { Listed } from "../model.ts";
import { at } from "./time.ts";

// Months count from 0, so 10 is November.
const november = (day: number, hours: number, minutes: number) =>
  new Date(2026, 10, day, hours, minutes);

export const OTHERS: readonly Listed[] = [
  {
    id: "tidewell",
    role: "Design Systems Engineer",
    company: "Tidewell Labs",
    location: "Remote, Europe",
    route: "site",
    status: "inbox",
    changed: at(8, 55),
  },
  {
    id: "quillmark",
    role: "Frontend Engineer, Editor",
    company: "Quillmark",
    location: "Amsterdam, hybrid",
    route: "email",
    status: "inbox",
    changed: november(30, 18, 4),
  },
  {
    id: "saltmarsh",
    role: "Senior Frontend Engineer",
    company: "Saltmarsh Freight",
    location: "Manchester, hybrid",
    route: "site",
    status: "applied",
    changed: november(27, 16, 30),
  },
  {
    id: "larkfield",
    role: "Frontend Engineer",
    company: "Larkfield Health",
    location: "Remote, UK",
    route: "board",
    status: "applied",
    changed: november(26, 10, 12),
  },
  {
    id: "rimal",
    role: "مهندسة واجهات أمامية",
    company: "رمال للبرمجيات",
    location: "دبي",
    route: "site",
    status: "applied",
    changed: november(23, 13, 45),
  },
  {
    id: "copperleaf",
    role: "UI Developer",
    company: "Copperleaf Studio",
    location: "Leeds",
    route: "email",
    status: "applied",
    changed: november(19, 9, 5),
  },
  {
    id: "pebblestone",
    role: "Frontend Engineer, Payments",
    company: "Pebblestone Finance",
    location: "London, hybrid",
    route: "site",
    status: "interview",
    changed: november(30, 15, 0),
  },
  {
    id: "hollowfern",
    role: "React Developer",
    company: "Hollowfern Games",
    location: "Remote",
    route: "board",
    status: "archived",
    changed: november(12, 11, 40),
  },
];
