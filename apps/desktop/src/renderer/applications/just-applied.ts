// The application the person just marked as applied, whose record opens in its place and says once
// where it is and what comes next. It is told no more after the person leaves that record.
let latest: string | undefined;

export const justApplied = {
  note: (application: string): void => {
    latest = application;
  },
  is: (application: string): boolean => latest === application,
  over: (application: string): void => {
    if (latest === application) latest = undefined;
  },
};
