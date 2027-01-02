// The screens of the app and what each is opened with.
import type { FormOf } from "./profile/forms.ts";

/** Settings and the pages it opens, before and after a computer is connected. */
export type SettingsScreens = {
  readonly settings: undefined;
  readonly computer: undefined;
  readonly language: undefined;
  readonly keeps: undefined;
  readonly help: undefined;
};

export type Screens = SettingsScreens & {
  readonly welcome: undefined;
  readonly connect: undefined;
  readonly unreadable: undefined;
  /** The phone's own tab bar, with the first page of each tab. */
  readonly tabs: undefined;
  readonly application: { readonly application: string };
  /** The two that a card of an application opens. */
  readonly languages: { readonly application: string };
  readonly cvPages: { readonly application: string };
  readonly live: { readonly application: string };
  /** One of the person's CVs, and the screens it opens. */
  readonly cv: { readonly id: string };
  readonly cvFile: { readonly id: string; readonly own: boolean };
  readonly cvEdit: { readonly id: string };
  readonly cvLanguage: { readonly id: string };
  readonly cvEntries: { readonly id: string };
  readonly cvSkills: { readonly id: string };
  /** A new CV from a file on this phone. */
  readonly newCv: undefined;
  /** One entry of its review, in the person's words. */
  readonly newCvEntry: { readonly id: string };
  /** The searches for jobs, one of them, and the one yes to the jobs ticked in it. */
  readonly searches: undefined;
  readonly foundJobs: { readonly search: string };
  readonly prepareJobs: { readonly search: string };
  /** My profile, one of its forms, and the list the salary's currency is picked from. */
  readonly profile: undefined;
  readonly profileForm: { readonly of: FormOf };
  readonly profileCurrency: undefined;
};
