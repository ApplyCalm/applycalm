// The templates a CV prints in, by the names the `template` column stores (ARCHITECTURE §7, step 4).

export const CV_TEMPLATES = ["clean-classic", "compact", "modern"] as const;
export type CvTemplate = (typeof CV_TEMPLATES)[number];

/** The template a CV names. One the app does not have, such as a later app's, prints as Classic. */
export const templateOf = (stored: string | undefined): CvTemplate =>
  CV_TEMPLATES.find((template) => template === stored) ?? "clean-classic";
