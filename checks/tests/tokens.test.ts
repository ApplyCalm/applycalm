import assert from "node:assert/strict";
import { test } from "node:test";
import { findTokenFaults } from "../tokens.ts";

const screen = (text: string) => ({ path: "apps/desktop/src/renderer/Panel.tsx", text });
const sheet = (text: string) => ({ path: "apps/desktop/src/renderer/styles.css", text });
const markFile = (text: string) => ({
  path: "apps/desktop/src/renderer/workspace/ProviderMark.tsx",
  text,
});
const messagesOf = (file: { path: string; text: string }) =>
  findTokenFaults([file]).map((finding) => finding.message);

void test("tokens, Tailwind's steps and icons from the one set pass", () => {
  const code = [
    'import { Check } from "lucide-react";',
    '<b className="bg-surface text-ink size-4 w-(--anchor-width) grid-cols-[1fr_auto]" />',
    '<a href="#preview/applications" />',
  ].join("\n");
  assert.deepEqual(messagesOf(screen(code)), []);
});

void test("the phone app's screens take their colours from its own sheet", () => {
  const text = 'export const LIGHT = { ink: "#1d1c1a" };';
  const messages = ["Line 1 writes a colour, not a token: #1d1c1a"];
  assert.deepEqual(messagesOf({ path: "apps/mobile/src/screens/Panel.tsx", text }), messages);
  assert.deepEqual(messagesOf({ path: "apps/mobile/src/parts/panel.ts", text }), messages);
  assert.deepEqual(messagesOf({ path: "apps/mobile/src/theme/tokens.ts", text }), []);
});

void test("the phone app alone takes its icons from the one set's own package for phones", () => {
  const text = 'import Check from "lucide-react-native/icons/check";';
  assert.deepEqual(messagesOf({ path: "apps/mobile/src/parts/Panel.tsx", text }), []);
  assert.deepEqual(messagesOf(screen(text)), [
    "Line 1 takes an icon from another set: lucide-react-native/icons/check",
  ]);
  const other = 'import { Check } from "react-native-vector-icons";';
  assert.deepEqual(messagesOf({ path: "apps/mobile/src/parts/Panel.tsx", text: other }), [
    "Line 1 takes an icon from another set: react-native-vector-icons",
  ]);
});

void test("a colour written into a class or a style is a fault", () => {
  const code = [
    '<b className="bg-[#1d1c1a] text-[rgb(29_28_26)]" />',
    '<i style={{ color: "#fff", background: "oklch(0.5 0.1 250)" }} />',
  ].join("\n");
  assert.deepEqual(messagesOf(screen(code)), [
    "Line 1 writes a colour, not a token: #1d1c1a",
    "Line 1 writes a colour, not a token: rgb(",
    "Line 2 writes a colour, not a token: #fff",
    "Line 2 writes a colour, not a token: oklch(",
  ]);
});

void test("a pixel value written into a class or a style is a fault", () => {
  const code = ['<b className="w-[13px] mt-[-2.5px]" />', '<i style={{ width: "12px" }} />'].join(
    "\n",
  );
  assert.deepEqual(messagesOf(screen(code)), [
    "Line 1 writes a pixel value, not a token: 13px",
    "Line 1 writes a pixel value, not a token: -2.5px",
    "Line 2 writes a pixel value, not a token: 12px",
  ]);
});

void test("a value among others, with Tailwind's _ for a space or in a style's list, is a fault", () => {
  const code = [
    '<b className="m-[3px_auto] shadow-[0_0_#000_inset]" />',
    '<i style={{ border: "1px solid #fff", margin: "0 4px" }} />',
  ].join("\n");
  assert.deepEqual(messagesOf(screen(code)), [
    "Line 1 writes a pixel value, not a token: 3px",
    "Line 1 writes a colour, not a token: #000",
    "Line 2 writes a pixel value, not a token: 1px",
    "Line 2 writes a colour, not a token: #fff",
    "Line 2 writes a pixel value, not a token: 4px",
  ]);
});

void test("a number sign or a size in made-up text passes", () => {
  const code = 'const job = { text: "Ticket #4021 asks for a 4px grid and #fff copy." };';
  assert.deepEqual(messagesOf(screen(code)), []);
});

void test("an icon drawn by hand or taken from another set is a fault", () => {
  const code = [
    'import { House } from "react-icons/fa";',
    'import { BellIcon } from "@heroicons/react/24/outline";',
    '<svg viewBox="0 0 16 16"><path d="M0 0h16" /></svg>',
  ].join("\n");
  assert.deepEqual(messagesOf(screen(code)), [
    "Line 1 takes an icon from another set: react-icons/fa",
    "Line 2 takes an icon from another set: @heroicons/react/24/outline",
    "Line 3 draws an icon by hand: <svg",
  ]);
});

void test("only the provider mark file may draw the picker icon", () => {
  const mark = '<svg viewBox="0 0 24 24" className="fill-current"><path d="M0 0h24" /></svg>';
  const marks = markFile(mark);
  assert.deepEqual(messagesOf(marks), []);
  assert.deepEqual(messagesOf(screen(mark)), ["Line 1 draws an icon by hand: <svg"]);
  const coloured = { ...marks, text: '<svg className="fill-[#d97757]" />' };
  assert.deepEqual(messagesOf(coloured), ["Line 1 writes a colour, not a token: #d97757"]);
  const otherSet = { ...marks, text: 'import { House } from "react-icons/fa";' };
  assert.deepEqual(messagesOf(otherSet), ["Line 1 takes an icon from another set: react-icons/fa"]);
});

void test("provider marks inherit their colour and use local paths", () => {
  const named = [
    '<svg><path fill="black" d="M0 0" /></svg>',
    '<svg style={{ fill: "white" }} />',
    '<stop stopColor="red" />',
    "<path stroke={tint} />",
  ].join("\n");
  assert.deepEqual(messagesOf(markFile(named)), [
    'Line 1 writes a colour, not a token: fill="black"',
    'Line 2 writes a colour, not a token: fill: "white"',
    'Line 3 writes a colour, not a token: stopColor="red"',
    "Line 4 writes a colour, not a token: stroke={tint}",
  ]);
  const picture = '<svg><image href="https://example.com/x.png" /><use href="#a" /></svg>';
  assert.deepEqual(messagesOf(markFile(picture)), [
    "Line 1 draws an icon by hand: <image",
    "Line 1 draws an icon by hand: <use",
  ]);
  assert.deepEqual(messagesOf(markFile('<svg className="size-4 fill-red-500" />')), [
    "Line 1 writes a colour, not a token: fill-red-500",
  ]);
  const close = "export function CloseIcon() {\n  return <svg />;\n}";
  assert.deepEqual(messagesOf(markFile(close)), ["Line 1 draws an icon by hand: CloseIcon"]);
  const own = [
    "export function CodexMark() {",
    '  return <svg fill="currentColor"><path fill="none" fillRule="evenodd" /></svg>;',
    "}",
  ].join("\n");
  assert.deepEqual(messagesOf(markFile(own)), []);
});

void test("a constant in the mark file can hold geometry without being a component", () => {
  assert.deepEqual(messagesOf(markFile('const VIEW_BOX = "100 100 411 411";')), []);
  assert.deepEqual(messagesOf(markFile("const CloseIcon = () => <svg />;")), [
    "Line 1 draws an icon by hand: CloseIcon",
  ]);
});

void test("a path cannot set its own colour with an arbitrary class", () => {
  const path = '<svg><path className="fill-[black] stroke-[var(--ink)]" /></svg>';
  assert.deepEqual(messagesOf(markFile(path)), [
    "Line 1 writes a colour, not a token: fill-[black]",
    "Line 1 writes a colour, not a token: stroke-[var(--ink)]",
  ]);
});

void test("a provider mark cannot pull in a picture through SVG or CSS", () => {
  for (const tag of ["feImage", "a", "mask", "pattern"]) {
    const picture = `<svg><${tag} href="https://example.com/other.svg" /></svg>`;
    assert.deepEqual(messagesOf(markFile(picture)), [`Line 1 draws an icon by hand: <${tag}`]);
  }
  const image = '<svg style={{ backgroundImage: "url(https://example.com/image.png)" }} />';
  assert.deepEqual(messagesOf(markFile(image)), ["Line 1 draws an icon by hand: url("]);
});

void test("marks cannot override the text colour through CSS or computed paint", () => {
  for (const code of [
    '<path className="[fill:red]" />',
    "<svg style={{ fill: tint, stroke: `white` }} />",
    "<svg style={{ fill }} />",
    'const currentColor = "red"; <svg fill={currentColor} />',
    '<svg><style>{"path { fill: red; }"}</style></svg>',
    "<svg className={tone} />",
  ])
    assert.ok(messagesOf(markFile(code)).length > 0, code);
});

void test("only named marks can be exported and only the agent picker can import them", () => {
  for (const code of [
    "export default function () { return <svg />; }",
    "export default () => <svg />;",
    "export let CloseIcon = () => <svg />;",
    "export { CodexMark as CloseIcon };",
  ])
    assert.ok(messagesOf(markFile(code)).length > 0, code);
  const use = 'import { CodexMark } from "./ProviderMark.tsx";';
  assert.deepEqual(
    messagesOf({ path: "apps/desktop/src/renderer/workspace/AgentPicker.tsx", text: use }),
    [],
  );
  assert.deepEqual(messagesOf(screen(use)), ["Line 1 draws an icon by hand: ./ProviderMark.tsx"]);
});

void test("other screens cannot load the provider mark by a JS path or a dynamic import", () => {
  for (const code of [
    'import { CodexMark } from "./workspace/ProviderMark.js";',
    'const marks = await import("./ProviderMark.tsx");',
    "const marks = await import(`./ProviderMark`);",
  ])
    assert.ok(messagesOf(screen(code)).length > 0, code);
});

void test("the picker cannot re-export its provider marks", () => {
  const path = "apps/desktop/src/renderer/workspace/AgentPicker.tsx";
  for (const text of [
    'export { CodexMark } from "./ProviderMark.tsx";',
    'export * from "./ProviderMark.tsx";',
    'import { CodexMark } from "./ProviderMark.tsx";\nexport { CodexMark as Glyph };',
    'import { CodexMark as Glyph } from "./ProviderMark.tsx";\nexport { Glyph };',
  ])
    assert.ok(messagesOf({ path, text }).length > 0, text);
});

void test("a picker import can draw the mark but cannot assign it to another export", () => {
  const path = "apps/desktop/src/renderer/workspace/AgentPicker.tsx";
  for (const name of ["CodexMark", "Badge"]) {
    const spec = name === "Badge" ? "CodexMark as Badge" : name;
    const use = `import { ${spec} } from "./ProviderMark.tsx";\n`;
    const text = use + `export const Glyph = ${name};`;
    assert.ok(messagesOf({ path, text }).length > 0, text);
    const picker = use + `export function AgentPicker() { return <${name} />; }`;
    assert.deepEqual(messagesOf({ path, text: picker }), []);
  }
});

void test("a return type does not exempt an icon from the mark naming rule", () => {
  const text = 'export const CloseIcon = (): ReactElement => <svg fill="currentColor" />;';
  assert.deepEqual(messagesOf(markFile(text)), ["Line 1 draws an icon by hand: CloseIcon"]);
});

void test("each provider SVG must take the text colour even when no other fill is set", () => {
  const own = '<svg className="size-4 fill-current"><path d="M0 0" /></svg>';
  const plain = '<svg className="size-4"><path d="M0 0" /></svg>';
  assert.deepEqual(messagesOf(markFile(own)), []);
  assert.deepEqual(messagesOf(markFile(own + "\n" + plain)), [
    "Line 2 leaves the provider mark without the text colour: <svg",
  ]);
});

void test("a provider mark cannot animate its fill", () => {
  for (const tag of ["animate", "set"]) {
    const text = `<svg fill="currentColor"><${tag} attributeName="fill" to="red" /></svg>`;
    assert.ok(messagesOf(markFile(text)).length > 0, tag);
  }
});

void test("a wrapped component in the provider file still needs a mark name", () => {
  for (const wrap of ["memo", "React.memo", "forwardRef"]) {
    const draw = `${wrap}(() => <svg fill="currentColor" />)`;
    assert.deepEqual(messagesOf(markFile(`export const CloseIcon = ${draw};`)), [
      "Line 1 draws an icon by hand: CloseIcon",
    ]);
    assert.deepEqual(messagesOf(markFile(`export const CodexMark = ${draw};`)), []);
  }
});

void test("the provider path must be fixed in the mark file", () => {
  for (const data of ["d={path}", "d={props.path}", "{...props}"]) {
    const text = `export function CodexMark(props) {
      return <svg fill="currentColor"><path ${data} /></svg>;
    }`;
    assert.ok(messagesOf(markFile(text)).length > 0, data);
  }
  assert.deepEqual(messagesOf(markFile('<svg fill="currentColor"><path d="M0 0h24" /></svg>')), []);
});

void test("the project's own icon part, imported by its path, passes", () => {
  const code = 'import { Icon } from "./Icon.tsx";\nimport { Icon as Glyph } from "../Icon.tsx";';
  assert.deepEqual(messagesOf(screen(code)), []);
});

void test("a colour, a pixel value or an icon in a style sheet is a fault", () => {
  const css = [
    ".note:dir(rtl) {",
    "  margin: 3px;",
    "  color: #fff;",
    '  background: url("./arrow.svg") rgb(0 0 0 / 0.5);',
    "}",
  ].join("\n");
  assert.deepEqual(messagesOf(sheet(css)), [
    "Line 2 writes a pixel value, not a token: 3px",
    "Line 3 writes a colour, not a token: #fff",
    "Line 4 draws an icon by hand: arrow.svg",
    "Line 4 writes a colour, not a token: rgb(",
  ]);
});

void test("the tokens' own sheet and comments pass", () => {
  const tokens = {
    path: "packages/ui/src/styles.css",
    text: ":root { --ink: #1d1c1a; top: -1px; }",
  };
  assert.deepEqual(messagesOf(tokens), []);
  assert.deepEqual(messagesOf(sheet("/* #fff and 3px */\n.x { color: var(--ink); }")), []);
  assert.deepEqual(messagesOf(screen('// bg-[#fff] w-[3px]\n<b className="bg-ink" />')), []);
});

void test("a shared part is read, and code outside the screens is not", () => {
  const part = { path: "packages/ui/src/Button.tsx", text: '<b className="bg-[#000]" />' };
  assert.equal(findTokenFaults([part]).length, 1);
  const main = { path: "apps/desktop/src/main/main.ts", text: 'const types = { ".svg": "#fff" };' };
  assert.deepEqual(findTokenFaults([main]), []);
});

// CodeQL found that the pattern for a string of lengths could backtrack on a run of digits that
// does not end as a length. On Bun each such string cost about 800 ms, so 20 of them outlast the
// test's time limit.
void test("runs of digits that are not lengths are read at once", () => {
  const lines = Array.from({ length: 20 }, (_, index) => {
    const digits = "9".repeat(30 + index);
    return `const id${index} = "${digits}x"; const tag${index} = ".${"99.".repeat(30)}x";`;
  });
  assert.deepEqual(messagesOf(screen(lines.join("\n"))), []);
});
