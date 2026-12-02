# Spike: an Arabic CV that application systems read back right

The owner asked on 2026-12-02 that every CV ApplyCalm makes reads correctly in an application system, and chose a spike when Arabic text read back from the printed PDF came out wrong ([ARCHITECTURE §12.4](../../docs/ARCHITECTURE.md)).

**Answer: no PDF reads right in every reader, so an Arabic CV gets a DOCX as well as its PDF.** Chromium's PDF is correct by the PDF spec, and macOS PDFKit reads every word of it once its Arabic presentation forms, such as ﻼ for لا, are normalised (NFKC). pdftotext (Poppler) and pdf.js misread about a third of the words. Every change to the PDF that helps one of them breaks another reader. The owner chose on 2026-12-02 to print Chromium's PDF unchanged and to save a DOCX beside it, written by ApplyCalm's own code, with no new package. The CV engine writes the DOCX. Saving it beside the PDF is planned for the screen that saves a CV, which is not built yet.

Run on 2026-12-02 on macOS with Electron 45.4.1, pdftotext from Poppler, pdf.js 6.5.438 through the CV engine's `textOf`, and PDFKit through JavaScript for Automation. The sample is the made-up Arabic CV of the approved print pictures. A word counts as read right when it appears whole in the reader's text after NFKC normalisation and with the direction marks removed. Throwaway scripts in the session's scratch folder made the variants; none is kept, because the result is a decision and not code.

## What Chromium writes

Skia, Chromium's PDF writer, already writes the structures meant for this:

- each right-to-left run is marked `/ReversedChars`, since its glyphs are drawn in visual order;
- each glyph group carries its letters in reading order in an `/ActualText` span, such as لا for the lam-alef ligature, بر for the ligature of those two letters, and وّ for a letter with its shadda;
- the font's Unicode map gives each glyph its Arabic presentation form, such as U+FEFC for lam-alef.

pdftotext and pdf.js reverse the whole run letter by letter, the inside of each group included, so لا reads ال and الخبرة reads الخربة. They also place a shadda or tanwin before its letter, and insert a space where a letter that does not join leaves a gap, as in بكالور يوس. A PDF that LibreOffice made from the same text reads wrong in pdftotext the same way.

## Arabic words read wrong, of 48

| PDF                                                 | pdftotext | pdf.js | PDFKit |
| :-------------------------------------------------- | --------: | -----: | -----: |
| Chromium's, unchanged                               |        18 |     14 |      0 |
| Groups written backwards in the `/ActualText` spans |         8 |     14 |      0 |
| Spans and the Unicode map both written backwards    |         8 |      7 |      9 |
| Required ligatures off, so لا is drawn unjoined      |        10 |      7 |      0 |

These changed nothing: a tagged PDF (`generateTaggedPDF`), and the macOS Arabic fonts Geeza Pro and SF Arabic in place of IBM Plex Sans Arabic.

Writing a group backwards breaks the spec, so a reader that follows it would read that group backwards. Adobe's reader could not be tried on this machine. Turning ligatures off draws لا as a separate lam and alef, which an Arabic reader sees as a mistake.

## Why a DOCX

A DOCX stores the letters themselves in reading order, with no glyphs between them and the reader. Many application forms take a DOCX, and some systems prefer one.
