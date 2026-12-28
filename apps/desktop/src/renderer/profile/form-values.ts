// The fields of a form on the page, as core's profile-forms.ts reads them.
import type { Fields } from "@applycalm/core/profile-forms";

/** The form's fields. A file, which these forms never hold, reads as empty. */
export function fieldsOf(form: HTMLFormElement): Fields {
  const data = new FormData(form);
  return (name) => {
    const value = data.get(name);
    return typeof value === "string" ? value : "";
  };
}
