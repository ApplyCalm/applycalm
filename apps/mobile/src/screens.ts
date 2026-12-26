// The screens of the app and what each is opened with.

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
};
