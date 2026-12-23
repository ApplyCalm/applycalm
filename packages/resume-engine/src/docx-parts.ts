// The fixed parts of a DOCX (ECMA-376 Part 1 and Part 2): the package's content types and links,
// the styles, the one bullet list and the file's properties. The CV's text is in docx.ts.
import type { DocxLook } from "./docx-looks.ts";

export const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml";

export const CONTENT_TYPES = `${DECLARATION}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${TYPE}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${TYPE}.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="${TYPE}.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;

export const PACKAGE_RELS = `${DECLARATION}<Relationships xmlns="${PACKAGE_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${PACKAGE_REL.replace("relationships", "relationships/metadata/core-properties")}" Target="docProps/core.xml"/></Relationships>`;

export const DOCUMENT_RELS = `${DECLARATION}<Relationships xmlns="${PACKAGE_REL}"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="${REL}/settings" Target="settings.xml"/></Relationships>`;

/** Sizes are in half points, as Word writes them: 20 is the PDF's 10 pt. */
const size = (halfPoints: number) => `<w:sz w:val="${halfPoints}"/><w:szCs w:val="${halfPoints}"/>`;
// Arial is on every computer that opens a DOCX and draws Arabic, so the page looks as written.
const FONT = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>';

const colourOf = ({ colour }: DocxLook) =>
  colour === undefined ? "" : `<w:color w:val="${colour}"/>`;

const ruleOf = ({ rule: { side, width, space, colour } }: DocxLook) =>
  `<w:pBdr><w:${side} w:val="single" w:sz="${width}" w:space="${space}" w:color="${colour}"/></w:pBdr>`;

/** The styles of a CV in `look`: its text, the person's name, its headings and its bullets. */
export const stylesXml = (look: DocxLook) =>
  `${DECLARATION}<w:styles xmlns:w="${W_NS}"><w:docDefaults><w:rPrDefault><w:rPr>${FONT}${size(look.text)}</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${look.line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr>${colourOf(look)}${size(look.name)}</w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/>${ruleOf(look)}<w:spacing w:before="${look.above.heading}" w:after="${look.underHeading}"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/>${colourOf(look)}${size(look.heading)}</w:rPr></w:style><w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:qFormat/></w:style></w:styles>`;

// Tabs part the pieces of a line (docx.ts), so their stops sit 1 mm apart, not 12.7 mm as in Word.
export const SETTINGS = `${DECLARATION}<w:settings xmlns:w="${W_NS}"><w:defaultTabStop w:val="57"/></w:settings>`;

export const BULLET_LIST = 1;

export const NUMBERING = `${DECLARATION}<w:numbering xmlns:w="${W_NS}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:pPr><w:ind w:start="240" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="${BULLET_LIST}"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

/** The file's properties, which name the person, already escaped, and the CV's language. */
export const coreProperties = (title: string, language: string) =>
  `${DECLARATION}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:language>${language}</dc:language></cp:coreProperties>`;

export const documentXml = (body: string) =>
  `${DECLARATION}<w:document xmlns:w="${W_NS}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`;
