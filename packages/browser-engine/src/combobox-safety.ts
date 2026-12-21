// Prototype-safe safety and sensitivity evaluations for custom ARIA combobox options
// (combobox.ts). Runs in Chromium via Playwright evaluate; walks open shadow roots and fails
// closed if DOM prototypes are unavailable or traversal bounds are exceeded.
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
    const d =
      typeof p === "object" && p !== null ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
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
    'button, a, label, [role~="button" i], [role~="link" i], input[type=submit], input[type=image], input[type=button], input[type=reset]';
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
 * Verifies an option contains no interactive descendant, traversing open shadow roots (fail closed
 * above 2000 visited elements).
 */
export function isSafeOptionDescendants(node: unknown): boolean {
  const specs = "Element.matches Element.children Element.shadowRoot DocumentFragment.children";
  const [matches, childrenOf, shadowOf, fragChildren] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d =
      typeof p === "object" && p !== null ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof matches !== "function" ||
    typeof childrenOf !== "function" ||
    typeof shadowOf !== "function"
  )
    return false;
  const dangerous =
    'button, a, label, [role~="button" i], [role~="link" i], input[type=submit], input[type=image], input[type=button], input[type=reset]';
  const stack: unknown[] = [];
  const enqueue = (el: unknown) => {
    const shadow: unknown = Reflect.apply(shadowOf, el, []);
    const lists = [
      Reflect.apply(childrenOf, el, []),
      shadow !== null && shadow !== undefined && typeof fragChildren === "function"
        ? Reflect.apply(fragChildren, shadow, [])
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
 * Reads an option's accessible words: `aria-label`, `aria-labelledby`, `title`, `textContent`,
 * and generated CSS `::before`/`::after` content. Returns `null` if prototypes are missing.
 */
export function readOptionOwnWords(node: unknown): string | null {
  const specs =
    "Node.ownerDocument Node.getRootNode Element.getAttribute Node.textContent Document.getElementById ShadowRoot.getElementById";
  const [ownerDoc, rootOf, getAttr, textOf, docById, shadowById] = specs
    .split(" ")
    .map((spec): unknown => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d =
        typeof p === "object" && p !== null ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return d?.get ?? d?.value;
    });
  if (
    typeof ownerDoc !== "function" ||
    typeof rootOf !== "function" ||
    typeof getAttr !== "function" ||
    typeof textOf !== "function"
  )
    return null;
  const text = (el: unknown): string => {
    const raw: unknown = Reflect.apply(textOf, el, []);
    return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  };
  const attr = (el: unknown, name: string): string => {
    const raw: unknown = Reflect.apply(getAttr, el, [name]);
    return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  };
  const doc: unknown = Reflect.apply(ownerDoc, node, []);
  const root: unknown = Reflect.apply(rootOf, node, []) ?? doc;
  const parts = [attr(node, "aria-label"), attr(node, "title"), text(node)].filter(Boolean);
  for (const id of attr(node, "aria-labelledby").split(/\s+/).filter(Boolean)) {
    const found =
      (typeof shadowById === "function" && root !== doc && root
        ? Reflect.apply(shadowById, root, [id])
        : null) ??
      (typeof docById === "function" && doc ? Reflect.apply(docById, doc, [id]) : null);
    if (found !== null && found !== undefined) parts.push(text(found));
  }
  const view: unknown = typeof doc === "object" && doc ? Reflect.get(doc, "defaultView") : null;
  const getStyle: unknown =
    typeof view === "object" && view ? Reflect.get(view, "getComputedStyle") : null;
  if (typeof getStyle === "function") {
    for (const pseudo of ["::before", "::after"]) {
      const s: unknown = Reflect.apply(getStyle, view, [node, pseudo]);
      const raw: unknown = typeof s === "object" && s ? Reflect.get(s, "content") : "";
      if (typeof raw === "string" && raw.startsWith('"') && raw.endsWith('"') && raw.length > 2)
        parts.push(raw.slice(1, -1).trim());
    }
  }
  return parts.filter(Boolean).join(" ").trim();
}

/**
 * Walks enclosing ancestors across open shadow roots to verify an enclosing `[role~="listbox" i]`
 * and collect `<fieldset><legend>`, container `aria-label`, and `title` words. Returns `null`
 * if prototypes are missing, depth exceeds 64, or no listbox encloses `node`.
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
  const clean = (raw: unknown): string =>
    typeof raw === "string" && typeof tOf === "function" ? raw.replace(/\s+/g, " ").trim() : "";
  const stepUp = (el: unknown): unknown => {
    const r: unknown = Reflect.apply(rOf, el, []);
    const w: unknown = Reflect.apply(rOf, el, [{ composed: true }]);
    return (
      Reflect.apply(slot, el, []) ??
      Reflect.apply(par, el, []) ??
      (r === w ? null : Reflect.apply(host, r, []))
    );
  };
  const groups: string[] = [];
  let foundListbox = false;
  const sel =
    '[role~="listbox" i], [role~="group" i], [role~="dialog" i], [role~="region" i], [role~="form" i]';
  for (
    let at: unknown = stepUp(node), steps = 0;
    at !== null && at !== undefined;
    steps += 1, at = stepUp(at)
  ) {
    if (steps > 64) return null;
    if (Reflect.apply(mat, at, ['[role~="listbox" i]']) === true) foundListbox = true;
    const legend: unknown =
      Reflect.apply(mat, at, ["fieldset"]) === true
        ? Reflect.apply(qOne, at, [":scope > legend"])
        : null;
    if (legend !== null && legend !== undefined) groups.push(clean(Reflect.apply(tOf, legend, [])));
    if (Reflect.apply(mat, at, [sel]) === true)
      groups.push(clean(Reflect.apply(gAttr, at, ["aria-label"])));
    groups.push(clean(Reflect.apply(gAttr, at, ["title"])));
  }
  return foundListbox ? groups.filter(Boolean) : null;
}

/**
 * Walks enclosing ancestors across open shadow roots to resolve `aria-labelledby` text on
 * enclosing `listbox`, `group`, `dialog`, `region`, and `form` containers.
 */
export function readAncestorLabelledBy(node: unknown): readonly string[] | null {
  const specs =
    "Node.ownerDocument Node.getRootNode Element.getAttribute Node.textContent Element.matches Element.assignedSlot Node.parentElement ShadowRoot.host Document.getElementById ShadowRoot.getElementById";
  const [oDoc, rOf, gAttr, tOf, mat, slot, par, host, dId, sId] = specs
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
  const resolveIds = (el: unknown): void => {
    const raw: unknown = Reflect.apply(gAttr, el, ["aria-labelledby"]);
    if (typeof raw !== "string" || raw.trim() === "") return;
    const doc: unknown = Reflect.apply(oDoc, el, []);
    const root: unknown = Reflect.apply(rOf, el, []) ?? doc;
    for (const id of raw.trim().split(/\s+/)) {
      const hit =
        (typeof sId === "function" && root !== doc && root
          ? Reflect.apply(sId, root, [id])
          : null) ?? (typeof dId === "function" && doc ? Reflect.apply(dId, doc, [id]) : null);
      const text: unknown = hit !== null && hit !== undefined ? Reflect.apply(tOf, hit, []) : "";
      if (typeof text === "string" && text.trim() !== "")
        groups.push(text.replace(/\s+/g, " ").trim());
    }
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
  const sel =
    '[role~="listbox" i], [role~="group" i], [role~="dialog" i], [role~="region" i], [role~="form" i]';
  for (
    let at: unknown = stepUp(node), steps = 0;
    at !== null && at !== undefined;
    steps += 1, at = stepUp(at)
  ) {
    if (steps > 64) return null;
    if (Reflect.apply(mat, at, [sel]) === true) resolveIds(at);
  }
  return groups;
}
