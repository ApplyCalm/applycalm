// Prototype-safe safety and sensitivity evaluations for custom ARIA combobox options
// (combobox.ts). Runs in Chromium via Playwright evaluate; walks open shadow roots and slotted
// elements, keeps raw odd characters intact, and fails closed if prototypes or bounds fail.
// A change here is the owner's to read line by line (AGENTS.md, rule 28).

/**
 * Verifies an option is enabled, does not itself match an interactive control, and has no
 * interactive ancestor across open shadow roots (fail closed above 1000 steps).
 */
export function isSafeOptionAncestors(node: unknown): boolean {
  const specs =
    "Element.getAttribute Element.matches Element.assignedSlot Node.parentElement Node.getRootNode ShadowRoot.host";
  const [getAttr, matches, slot, parent, rootOf, host] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof getAttr !== "function" ||
    typeof matches !== "function" ||
    typeof slot !== "function" ||
    typeof parent !== "function" ||
    typeof rootOf !== "function" ||
    typeof host !== "function"
  )
    return false;
  const disabled: unknown = Reflect.apply(getAttr, node, ["aria-disabled"]);
  if (typeof disabled === "string" && disabled.trim().toLowerCase() === "true") return false;
  const dangerous =
    'button, a, area, label, [role~="button" i], [role~="link" i], input[type=submit i], input[type=image i], input[type=button i], input[type=reset i]';
  let at: unknown = node;
  for (let steps = 0; at !== null && at !== undefined; steps += 1) {
    if (steps > 1000) return false;
    if (Reflect.apply(matches, at, [dangerous]) === true) return false;
    const root: unknown = Reflect.apply(rootOf, at, []);
    const whole: unknown = Reflect.apply(rootOf, at, [{ composed: true }]);
    const around: unknown = root === whole ? null : Reflect.apply(host, root, []);
    at = Reflect.apply(slot, at, []) ?? Reflect.apply(parent, at, []) ?? around;
  }
  return true;
}

/**
 * Verifies an option contains no interactive descendant across open shadow roots and slotted
 * elements (`HTMLSlotElement.prototype.assignedElements`), failing closed above 2000 elements.
 */
export function isSafeOptionDescendants(node: unknown): boolean {
  const specs =
    "Element.matches Element.namespaceURI Node.nodeName Element.children Element.shadowRoot DocumentFragment.children HTMLSlotElement.assignedElements";
  const [matches, nsGet, nameGet, childrenOf, shadowOf, fragChildren, assignedEls] = specs
    .split(" ")
    .map((spec): unknown => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return d?.get ?? d?.value;
    });
  if (
    typeof matches !== "function" ||
    typeof nsGet !== "function" ||
    typeof nameGet !== "function" ||
    typeof childrenOf !== "function" ||
    typeof shadowOf !== "function"
  )
    return false;
  const dangerous =
    'button, a, area, label, [role~="button" i], [role~="link" i], input[type=submit i], input[type=image i], input[type=button i], input[type=reset i]';
  const stack: unknown[] = [];
  const enqueue = (el: unknown) => {
    const shadow: unknown = Reflect.apply(shadowOf, el, []);
    const isSlot =
      Reflect.apply(nsGet, el, []) === "http://www.w3.org/1999/xhtml" &&
      Reflect.apply(nameGet, el, []) === "SLOT";
    const lists = [
      Reflect.apply(childrenOf, el, []),
      shadow !== null && shadow !== undefined && typeof fragChildren === "function"
        ? Reflect.apply(fragChildren, shadow, [])
        : null,
      isSlot && typeof assignedEls === "function"
        ? Reflect.apply(assignedEls, el, [{ flatten: true }])
        : null,
    ];
    for (const list of lists) {
      const len = typeof list === "object" && list ? Number(Reflect.get(list, "length") ?? 0) : 0;
      for (let i = 0; i < len; i += 1) {
        const child: unknown = typeof list === "object" && list ? Reflect.get(list, i) : null;
        if (child !== null && child !== undefined) stack.push(child);
      }
    }
  };
  enqueue(node);
  for (let visited = 0; stack.length > 0; visited += 1) {
    if (visited > 2000) return false;
    const next = stack.pop();
    if (Reflect.apply(matches, next, [dangerous]) === true) return false;
    enqueue(next);
  }
  return true;
}

/**
 * Reads an option's accessible word sources as separate raw strings (preserving odd characters
 * like U+FEFF): `aria-label`, `title`, `textContent`, `aria-labelledby`, child `aria-label`/`alt`/
 * `title`, and CSS `::before`/`::after` content. Returns `null` if prototypes are missing.
 */
export function readOptionOwnWords(node: unknown): readonly string[] | null {
  const specs =
    "Node.ownerDocument Node.getRootNode Element.getAttribute Node.textContent Element.querySelectorAll Document.getElementById DocumentFragment.getElementById";
  const [oDoc, rOf, gAttr, tOf, qAll, dId, fragId] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof oDoc !== "function" ||
    typeof rOf !== "function" ||
    typeof gAttr !== "function" ||
    typeof tOf !== "function" ||
    typeof qAll !== "function"
  )
    return null;
  const parts: string[] = [];
  const push = (raw: unknown) => {
    if (typeof raw !== "string") return;
    // Trim only ASCII whitespace so odd characters (U+FEFF, U+2028, U+2029) stay visible to holdsOdd.
    const trimmed = raw.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
    if (trimmed !== "") parts.push(trimmed);
  };
  push(Reflect.apply(gAttr, node, ["aria-label"]));
  push(Reflect.apply(gAttr, node, ["title"]));
  push(Reflect.apply(tOf, node, []));
  const doc: unknown = Reflect.apply(oDoc, node, []);
  const root: unknown = Reflect.apply(rOf, node, []) ?? doc;
  const idsRaw: unknown = Reflect.apply(gAttr, node, ["aria-labelledby"]);
  for (const id of typeof idsRaw === "string" ? idsRaw.trim().split(/\s+/).filter(Boolean) : []) {
    const found =
      (typeof fragId === "function" && root !== doc && root
        ? Reflect.apply(fragId, root, [id])
        : null) ?? (typeof dId === "function" && doc ? Reflect.apply(dId, doc, [id]) : null);
    if (found !== null && found !== undefined) push(Reflect.apply(tOf, found, []));
  }
  const kids: unknown = Reflect.apply(qAll, node, ["[aria-label], [alt], [title]"]);
  const kidLen = typeof kids === "object" && kids ? Number(Reflect.get(kids, "length") ?? 0) : 0;
  for (let i = 0; i < Math.min(kidLen, 64); i += 1) {
    const kid: unknown = typeof kids === "object" && kids ? Reflect.get(kids, i) : null;
    if (kid !== null && kid !== undefined) {
      push(Reflect.apply(gAttr, kid, ["aria-label"]));
      push(Reflect.apply(gAttr, kid, ["alt"]));
      push(Reflect.apply(gAttr, kid, ["title"]));
    }
  }
  const view: unknown = typeof doc === "object" && doc ? Reflect.get(doc, "defaultView") : null;
  const getStyle: unknown =
    typeof view === "object" && view ? Reflect.get(view, "getComputedStyle") : null;
  if (typeof getStyle === "function") {
    for (const pseudo of ["::before", "::after"]) {
      const s: unknown = Reflect.apply(getStyle, view, [node, pseudo]);
      const raw: unknown = typeof s === "object" && s ? Reflect.get(s, "content") : "";
      if (typeof raw === "string" && raw.startsWith('"') && raw.endsWith('"') && raw.length > 2)
        push(raw.slice(1, -1));
    }
  }
  return parts;
}

/**
 * Walks enclosing ancestors across open shadow roots to verify an enclosing `[role~="listbox" i]`
 * and collect `<fieldset><legend>`, `<table><caption>`, container `aria-label`, and `title` words.
 * Preserves odd characters. Returns `null` if prototypes fail, depth exceeds 64, or no listbox found.
 */
export function readAncestorLabels(node: unknown): readonly string[] | null {
  const specs =
    "Element.getAttribute Node.textContent Element.matches Element.querySelector Element.assignedSlot Node.parentElement Node.getRootNode ShadowRoot.host";
  const [gAttr, tOf, mat, qOne, slot, par, rOf, host] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof gAttr !== "function" ||
    typeof tOf !== "function" ||
    typeof mat !== "function" ||
    typeof qOne !== "function" ||
    typeof slot !== "function" ||
    typeof par !== "function" ||
    typeof rOf !== "function" ||
    typeof host !== "function"
  )
    return null;
  const groups: string[] = [];
  const push = (raw: unknown) => {
    const trimmed = typeof raw === "string" ? raw.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "") : "";
    if (trimmed !== "") groups.push(trimmed);
  };
  const stepUp = (el: unknown): unknown => {
    const r: unknown = Reflect.apply(rOf, el, []);
    const w: unknown = Reflect.apply(rOf, el, [{ composed: true }]);
    return (
      Reflect.apply(slot, el, []) ??
      Reflect.apply(par, el, []) ??
      (r === w ? null : Reflect.apply(host, r, []))
    );
  };
  let foundListbox = false;
  const sel =
    'form, dialog, section, nav, aside, main, article, fieldset, table, [role~="listbox" i], [role~="group" i], [role~="dialog" i], [role~="region" i], [role~="form" i]';
  for (
    let at: unknown = stepUp(node), steps = 0;
    at !== null && at !== undefined;
    steps += 1, at = stepUp(at)
  ) {
    if (steps > 64) return null;
    if (Reflect.apply(mat, at, ['[role~="listbox" i]']) === true) foundListbox = true;
    const childTag =
      Reflect.apply(mat, at, ["fieldset"]) === true
        ? ":scope > legend"
        : Reflect.apply(mat, at, ["table"]) === true
          ? ":scope > caption"
          : null;
    const child: unknown = childTag === null ? null : Reflect.apply(qOne, at, [childTag]);
    if (child !== null && child !== undefined) push(Reflect.apply(tOf, child, []));
    if (Reflect.apply(mat, at, [sel]) === true) push(Reflect.apply(gAttr, at, ["aria-label"]));
    push(Reflect.apply(gAttr, at, ["title"]));
  }
  return foundListbox ? groups : null;
}

/**
 * Walks enclosing ancestors across open shadow roots to resolve `aria-labelledby` text on native
 * and ARIA container landmarks (`DocumentFragment.prototype.getElementById` for shadow roots).
 */
export function readAncestorLabelledBy(node: unknown): readonly string[] | null {
  const specs =
    "Node.ownerDocument Node.getRootNode Element.getAttribute Node.textContent Element.matches Element.assignedSlot Node.parentElement ShadowRoot.host Document.getElementById DocumentFragment.getElementById";
  const [oDoc, rOf, gAttr, tOf, mat, slot, par, host, dId, fragId] = specs
    .split(" ")
    .map((spec): unknown => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return d?.get ?? d?.value;
    });
  if (
    typeof oDoc !== "function" ||
    typeof rOf !== "function" ||
    typeof gAttr !== "function" ||
    typeof tOf !== "function" ||
    typeof mat !== "function" ||
    typeof slot !== "function" ||
    typeof par !== "function" ||
    typeof host !== "function"
  )
    return null;
  const groups: string[] = [];
  const stepUp = (el: unknown): unknown => {
    const r: unknown = Reflect.apply(rOf, el, []);
    const w: unknown = Reflect.apply(rOf, el, [{ composed: true }]);
    return (
      Reflect.apply(slot, el, []) ??
      Reflect.apply(par, el, []) ??
      (r === w ? null : Reflect.apply(host, r, []))
    );
  };
  const sel =
    'form, dialog, section, nav, aside, main, article, fieldset, table, [role~="listbox" i], [role~="group" i], [role~="dialog" i], [role~="region" i], [role~="form" i]';
  for (
    let at: unknown = stepUp(node), steps = 0;
    at !== null && at !== undefined;
    steps += 1, at = stepUp(at)
  ) {
    if (steps > 64) return null;
    if (Reflect.apply(mat, at, [sel]) !== true) continue;
    const raw: unknown = Reflect.apply(gAttr, at, ["aria-labelledby"]);
    if (typeof raw !== "string" || raw.trim() === "") continue;
    const doc: unknown = Reflect.apply(oDoc, at, []);
    const root: unknown = Reflect.apply(rOf, at, []) ?? doc;
    for (const id of raw.trim().split(/\s+/)) {
      const hit =
        (typeof fragId === "function" && root !== doc && root
          ? Reflect.apply(fragId, root, [id])
          : null) ?? (typeof dId === "function" && doc ? Reflect.apply(dId, doc, [id]) : null);
      const text: unknown = hit !== null && hit !== undefined ? Reflect.apply(tOf, hit, []) : "";
      const trimmed = typeof text === "string" ? text.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "") : "";
      if (trimmed !== "") groups.push(trimmed);
    }
  }
  return groups;
}

/**
 * Inspects elements referenced by `aria-controls`/`aria-owns` (even while hidden) before typing
 * into a combobox, returning raw labels from those targets so sensitive pickers refuse before fill.
 */
export function readLinkedTargetWords(
  node: unknown,
  ids: readonly string[],
): readonly string[] | null {
  const specs =
    "Node.ownerDocument Node.getRootNode Element.getAttribute Node.textContent Document.getElementById DocumentFragment.getElementById";
  const [oDoc, rOf, gAttr, tOf, dId, fragId] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof oDoc !== "function" ||
    typeof rOf !== "function" ||
    typeof gAttr !== "function" ||
    typeof tOf !== "function"
  )
    return null;
  const doc: unknown = Reflect.apply(oDoc, node, []);
  const root: unknown = Reflect.apply(rOf, node, []) ?? doc;
  const words: string[] = [];
  const push = (raw: unknown) => {
    if (typeof raw !== "string") return;
    const trimmed = raw.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
    if (trimmed !== "") words.push(trimmed);
  };
  for (const id of ids) {
    const target =
      (typeof fragId === "function" && root !== doc && root
        ? Reflect.apply(fragId, root, [id])
        : null) ?? (typeof dId === "function" && doc ? Reflect.apply(dId, doc, [id]) : null);
    if (target === null || target === undefined) continue;
    push(Reflect.apply(gAttr, target, ["aria-label"]));
    push(Reflect.apply(gAttr, target, ["title"]));
    const refs: unknown = Reflect.apply(gAttr, target, ["aria-labelledby"]);
    for (const refId of typeof refs === "string" ? refs.trim().split(/\s+/).filter(Boolean) : []) {
      const lbl =
        (typeof fragId === "function" && root !== doc && root
          ? Reflect.apply(fragId, root, [refId])
          : null) ?? (typeof dId === "function" && doc ? Reflect.apply(dId, doc, [refId]) : null);
      if (lbl !== null && lbl !== undefined) push(Reflect.apply(tOf, lbl, []));
    }
  }
  return words;
}
