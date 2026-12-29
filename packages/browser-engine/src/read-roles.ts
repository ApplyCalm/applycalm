// The roles of the lines of a read that hold others: groups that name what they hold, and lists.

// A group the read names, as "Date of birth" over "Day", names the elements under it too: each
// role a form groups its fields in, named by its author alone. A row, a cell or a list's item takes
// its name from what it holds, and a landmark, an article or a menu groups a page, so none counts.
export const GROUP_ROLES: ReadonlySet<string> = new Set([
  "alertdialog",
  "combobox",
  "dialog",
  "form",
  "grid",
  "group",
  "list",
  "listbox",
  "radiogroup",
  "region",
  "search",
  "table",
  "tabpanel",
  "treegrid",
]);

// A list box, a combobox or an option holds the elements the read shows under it, named or not.
export const LIST_ROLES: ReadonlySet<string> = new Set(["combobox", "listbox", "option"]);
